// Run with: node --test test/test-habit-weekly-order.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');
const { createKernelLoader } = require('./helpers/kernel-loader.cjs');

const load = createKernelLoader();
const utils = load('src/utils/habitUtils.ts');
const monthly = load('src/utils/monthlyRepeat.ts');
const zhCN = JSON.parse(fs.readFileSync(path.join(__dirname, '../i18n/zh_CN.json'), 'utf8'));

class Element {
    constructor(tag) {
        this.tagName = tag;
        this.children = [];
        this.style = {};
        this.listeners = {};
        this.value = '';
        this.checked = false;
        this.textContent = '';
    }
    set innerHTML(html) {
        this.html = html;
        if (this.tagName === 'select') this.value = /value="([^"]*)"/.exec(html)?.[1] || '';
    }
    get innerHTML() { return this.html || ''; }
    appendChild(child) { child.parent = this; this.children.push(child); return child; }
    remove() { this.parent.children = this.parent.children.filter(item => item !== this); }
    setAttribute() {}
    addEventListener(name, callback) { this.listeners[name] = callback; }
    change(value) { this.value = value; this.listeners.change?.(); }
    querySelectorAll(selector) {
        const nodes = this.children.flatMap(child => [child, ...child.querySelectorAll('*')]);
        return nodes.filter(node => {
            if (selector === '*') return true;
            if (selector.startsWith('.')) return (node.className || '').split(' ').includes(selector.slice(1));
            const match = /^(\w+)?\[name="([^"]+)"\]$/.exec(selector);
            return match ? (!match[1] || node.tagName === match[1]) && node.name === match[2] : node.tagName === selector;
        });
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

function editorFixture(habitValue) {
    const saved = [];
    const file = path.join(__dirname, '../src/components/dialog/HabitEditDialog.ts');
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS }
    }).outputText;
    const dependencies = {
        '../../utils/habitUtils': utils,
        '../../utils/monthlyRepeat': monthly,
        '../../pluginInstance': { i18n: key => zhCN[key] ?? key },
        '../../utils/dateUtils': {
            getLogicalDateString: () => '2026-12-06',
            getLocalDateTimeString: () => '2026-12-06 10:00:00'
        },
        siyuan: { showMessage: () => {} }
    };
    const module = { exports: {} };
    class FormData {
        constructor(form) { this.form = form; }
        get(key) { return this.form.values[key] ?? this.form.querySelector(`[name="${key}"]`)?.value ?? null; }
    }
    new Function('require', 'module', 'exports', 'document', 'FormData', code)(
        name => dependencies[name] || {},
        module,
        module.exports,
        { createElement: tag => new Element(tag) },
        FormData
    );
    const editor = new module.exports.HabitEditDialog(habitValue, async result => saved.push(result));
    editor.dialog = { destroy() {} };
    const form = new Element('form');
    form.values = { title: '每周运动', color: '#66bb6a', startDate: habitValue?.startDate || '2026-12-01' };
    form.appendChild(editor.createFrequencyGroup());
    return {
        form,
        saved,
        submit: () => editor.handleSubmit(form, !habitValue, habitValue?.checkInEmojis || [{ emoji: '✅', value: 1 }], false)
    };
}

test('习惯编辑弹窗每周频率将周日排在周六后面且保持正确的星期值和回显', async () => {
    const existingHabit = {
        id: 'habit-weekly',
        title: '每周运动',
        startDate: '2026-12-01',
        target: 1,
        frequency: { type: 'weekly', interval: 1, weekdays: [0, 1, 6] },
        checkIns: {},
        checkInEmojis: [{ emoji: '✅', value: 1 }]
    };

    const fixture = editorFixture(existingHabit);
    const checks = fixture.form.querySelectorAll('input[name="weekday"]');

    assert.deepEqual(checks.map(cb => cb.value), ['1', '2', '3', '4', '5', '6', '0']);
    assert.deepEqual(
        checks.map(cb => cb.parent.querySelector('span').textContent),
        ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
    );
    assert.deepEqual(
        checks.filter(cb => cb.checked).map(cb => Number(cb.value)),
        [1, 6, 0]
    );

    await fixture.submit();
    assert.deepEqual(fixture.saved[0].frequency.weekdays, [1, 6, 0]);
    assert.equal(utils.shouldCheckInOnDate(fixture.saved[0], '2026-12-05'), true); // 周六
    assert.equal(utils.shouldCheckInOnDate(fixture.saved[0], '2026-12-06'), true); // 周日
    assert.equal(utils.shouldCheckInOnDate(fixture.saved[0], '2026-12-07'), true); // 周一
    assert.equal(utils.shouldCheckInOnDate(fixture.saved[0], '2026-12-08'), false); // 周二
});
