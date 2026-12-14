import { getMonthlyWeekRules } from './monthlyRepeat';

export function buildRRuleFromRepeat(repeat: any): string | null {
    if (!repeat?.enabled || repeat.type === 'after-completion') return null;
    const parts: string[] = [];
    const type = repeat.type || 'daily';
    switch (type) {
        case 'daily':
            parts.push('FREQ=DAILY');
            break;
        case 'weekly':
            parts.push('FREQ=WEEKLY');
            if (Array.isArray(repeat.weekDays) && repeat.weekDays.length) {
                const map = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
                const byday = repeat.weekDays
                    .map((d: number) => map[d])
                    .filter(Boolean)
                    .join(',');
                if (byday) parts.push(`BYDAY=${byday}`);
            }
            break;
        case 'monthly':
            parts.push('FREQ=MONTHLY');
            const monthlyWeekRules = getMonthlyWeekRules(repeat);
            if (monthlyWeekRules.length > 0) {
                const map = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
                const byday = monthlyWeekRules
                    .map(rule => `${rule.order}${map[rule.weekday]}`)
                    .filter(Boolean)
                    .join(',');
                if (byday) parts.push(`BYDAY=${byday}`);
            } else if (Array.isArray(repeat.monthDays) && repeat.monthDays.length) {
                parts.push(`BYMONTHDAY=${repeat.monthDays.join(',')}`);
            }
            break;
        case 'yearly':
            parts.push('FREQ=YEARLY');
            if (Array.isArray(repeat.months) && repeat.months.length) {
                parts.push(`BYMONTH=${repeat.months.join(',')}`);
            }
            if (Array.isArray(repeat.monthDays) && repeat.monthDays.length) {
                parts.push(`BYMONTHDAY=${repeat.monthDays.join(',')}`);
            }
            break;
        case 'custom':
            parts.push('FREQ=DAILY');
            if (Array.isArray(repeat.weekDays) && repeat.weekDays.length) {
                const map = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
                const byday = repeat.weekDays
                    .map((d: number) => map[d])
                    .filter(Boolean)
                    .join(',');
                if (byday) parts.push(`BYDAY=${byday}`);
            }
            if (Array.isArray(repeat.monthDays) && repeat.monthDays.length) {
                parts.push(`BYMONTHDAY=${repeat.monthDays.join(',')}`);
            }
            if (Array.isArray(repeat.months) && repeat.months.length) {
                parts.push(`BYMONTH=${repeat.months.join(',')}`);
            }
            break;
        default:
            parts.push('FREQ=DAILY');
    }

    if (repeat.interval && repeat.interval > 1) {
        parts.push(`INTERVAL=${repeat.interval}`);
    }

    if (repeat.endType === 'count' && repeat.endCount) {
        parts.push(`COUNT=${repeat.endCount}`);
    } else if (repeat.endType === 'date' && repeat.endDate) {
        try {
            const dt = new Date(repeat.endDate + 'T23:59:59');
            const until = `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(dt.getUTCDate()).padStart(2, '0')}T${String(dt.getUTCHours()).padStart(2, '0')}${String(dt.getUTCMinutes()).padStart(2, '0')}${String(dt.getUTCSeconds()).padStart(2, '0')}Z`;
            parts.push(`UNTIL=${until}`);
        } catch (e) {
            console.warn("Failed to build UNTIL", e);
        }
    }

    return parts.join(';');
}
