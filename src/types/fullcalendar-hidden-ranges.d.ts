// 类型增补：vendor/fullcalendar fork（timegrid-hidden-ranges 分支）新增的选项。
// 运行时由 vite alias 指向 vendor/fullcalendar 源码，类型仍来自 node_modules 的 @fullcalendar 6.1.21。
// FullCalendar 的 CalendarOptions 由 BaseOptionRefiners 映射生成（type alias，无法直接增补接口），
// 因此通过增补 BaseOptionRefiners 让新增选项进入 CalendarOptions 与 setOption 的键类型。
import type { Duration, DurationInput } from '@fullcalendar/core';

declare module '@fullcalendar/core/internal' {
    interface BaseOptionRefiners {
        /** 已选中事件也需长按才能开始触摸拖动，留出双击编辑的时间。 */
        delaySelectedEventDrag: BooleanConstructor;
        /** 正值启用时间轴先选中再拖动，指定移动和调整时长的触摸距离阈值。 */
        timeGridTouchDragMinDistance: NumberConstructor;

        /**
         * timegrid 视图中被折叠（隐藏）的时段列表。
         * 时间以 timegrid 持续时间轴计量，可超过 24h（如 { hours: 25 }）。
         */
        hiddenTimeRanges: (raw: Array<{ start: DurationInput; end: DurationInput }>) => Array<{ start: Duration; end: Duration }>;
    }
}
