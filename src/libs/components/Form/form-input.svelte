<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { i18n } from '../../../pluginInstance';
    export let type: string; // Setting Type
    export let key: string;
    export let value: any;

    // Optional parameters
    export let placeholder: string = '';
    export let options: { [key: string | number]: string } = {};
    export let slider: {
        min: number;
        max: number;
        step: number;
    } = { min: 0, max: 100, step: 1 };
    export let button: {
        label: string;
        callback?: () => void;
    } = { label: value, callback: () => {} };
    export let fnSize: boolean = true; // If the form input is used within setting panel context, it is usually given a fixed width by a class named "fn__size200".
    export let style: string = ''; // Custom style
    export let disabled: boolean = false;

    let showPassword = false;
    const dispatch = createEventDispatcher();

    function click() {
        button?.callback();
        dispatch('click', { key: key });
    }

    function changed() {
        dispatch('changed', { key: key, value: value });
    }

    function toggleMultiSelectOption(optionKey: string) {
        if (disabled) return;
        const current = Array.isArray(value) ? value.map(String) : [];
        const selected = new Set(current);
        if (selected.has(optionKey)) {
            selected.delete(optionKey);
        } else {
            selected.add(optionKey);
        }
        const orderedKeys = Object.keys(options);
        const nextValues = orderedKeys.filter(k => selected.has(k));
        value = nextValues;
        dispatch('changed', { key: key, value: nextValues });
    }
</script>

{#if type === 'checkbox'}
    <!-- Checkbox -->
    <input
        class="b3-switch fn__flex-center"
        id={key}
        type="checkbox"
        bind:checked={value}
        on:change={changed}
        {style}
    />
{:else if type === 'textinput'}
    <!-- Text Input -->
    <input
        class:b3-text-field={true}
        class:fn__flex-center={true}
        class:fn__size200={fnSize}
        id={key}
        {placeholder}
        {disabled}
        bind:value
        on:change={changed}
        {style}
    />
{:else if type === 'password'}
    <!-- Password Input -->
    <div style="position: relative; display: flex; align-items: center;" class:fn__size200={fnSize}>
        {#if showPassword}
            <input
                class:b3-text-field={true}
                style="width: 100%; padding-right: 28px; {style}"
                id={key}
                type="text"
                {placeholder}
                {disabled}
                bind:value
                on:change={changed}
            />
        {:else}
            <input
                class:b3-text-field={true}
                style="width: 100%; padding-right: 28px; {style}"
                id={key}
                type="password"
                {placeholder}
                {disabled}
                bind:value
                on:change={changed}
            />
        {/if}
        <svg
            class="b3-tooltips b3-tooltips__nw"
            aria-label={showPassword ? i18n('hidePassword') : i18n('showPassword')}
            on:click={() => (showPassword = !showPassword)}
            on:keydown={e => e.key === 'Enter' && (showPassword = !showPassword)}
            tabindex="0"
            role="button"
            style="position: absolute; right: 8px; cursor: pointer; opacity: 0.5; width: 14px; height: 14px; outline: none;"
        >
            {#if showPassword}
                <use xlink:href="#iconEyeoff"></use>
            {:else}
                <use xlink:href="#iconEye"></use>
            {/if}
        </svg>
    </div>
{:else if type === 'textarea'}
    <textarea
        class="b3-text-field fn__block"
        id={key}
        {placeholder}
        {disabled}
        style={`resize: vertical; height: 10em; white-space: nowrap; ${style}`}
        bind:value
        on:change={changed}
    />
{:else if type === 'number'}
    <input
        class:b3-text-field={true}
        class:fn__flex-center={true}
        class:fn__size200={fnSize}
        id={key}
        type="number"
        bind:value
        on:change={changed}
        {style}
    />
{:else if type === 'button'}
    <!-- Button Input -->
    <button
        class:b3-button={true}
        class:b3-button--outline={true}
        class:fn__flex-center={true}
        class:fn__size200={fnSize}
        id={key}
        on:click={click}
        {style}
    >
        {button.label}
    </button>
{:else if type === 'select'}
    <!-- Dropdown select -->
    <select
        class:b3-select={true}
        class:fn__flex-center={true}
        class:fn__size200={fnSize}
        id={key}
        {disabled}
        bind:value
        on:change={changed}
        {style}
    >
        {#each Object.entries(options) as [value, text]}
            <option {value}>{text}</option>
        {/each}
    </select>
{:else if type === 'multiselect'}
    <!-- Multi-select option chips -->
    <div class="form-multiselect" id={key} role="group" {style}>
        {#each Object.entries(options) as [optKey, text]}
            {@const isSelected = Array.isArray(value) && value.map(String).includes(optKey)}
            <button
                type="button"
                class="form-multiselect__option"
                class:form-multiselect__option--selected={isSelected}
                aria-pressed={isSelected}
                {disabled}
                on:click={() => toggleMultiSelectOption(optKey)}
            >
                <span class="form-multiselect__check" aria-hidden="true">
                    {#if isSelected}
                        <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="3 8.5 6.5 12 13 4.5" />
                        </svg>
                    {/if}
                </span>
                <span>{text}</span>
            </button>
        {/each}
    </div>
{:else if type == 'slider'}
    <!-- Slider -->
    <div class="b3-tooltips b3-tooltips__n" aria-label={value}>
        <input
            class:b3-slider={true}
            class:fn__size200={fnSize}
            id={key}
            min={slider.min}
            max={slider.max}
            step={slider.step}
            type="range"
            bind:value
            on:change={changed}
            {style}
        />
    </div>
{/if}

<style lang="scss">
    .form-multiselect {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
    }

    .form-multiselect__option {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 11px;
        border-radius: 6px;
        border: 1px solid var(--b3-border-color);
        background: var(--b3-theme-background);
        color: var(--b3-theme-on-surface);
        font-size: 12.5px;
        line-height: 1.4;
        cursor: pointer;
        user-select: none;
        transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;

        &:hover:not(:disabled) {
            border-color: color-mix(in srgb, var(--b3-theme-primary) 55%, var(--b3-border-color));
            background: color-mix(in srgb, var(--b3-theme-primary) 6%, var(--b3-theme-background));
        }

        &:disabled {
            opacity: 0.5;
            cursor: not-allowed;
        }

        &--selected {
            border-color: var(--b3-theme-primary);
            background: color-mix(in srgb, var(--b3-theme-primary) 12%, var(--b3-theme-background));
            color: var(--b3-theme-primary);
            font-weight: 500;

            &:hover:not(:disabled) {
                background: color-mix(in srgb, var(--b3-theme-primary) 18%, var(--b3-theme-background));
            }
        }
    }

    .form-multiselect__check {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 14px;
        height: 14px;
        border-radius: 3px;
        border: 1px solid var(--b3-border-color);
        background: var(--b3-theme-surface);
        flex-shrink: 0;
        transition: background-color 0.15s ease, border-color 0.15s ease;
    }

    .form-multiselect__option--selected .form-multiselect__check {
        border-color: var(--b3-theme-primary);
        background: var(--b3-theme-primary);
        color: var(--b3-theme-on-primary, #fff);
    }
</style>
