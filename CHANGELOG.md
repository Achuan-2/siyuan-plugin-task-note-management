## v7.3.9 / 20261227

- 📋 任务侧栏
  - 多选任务后，将任一选中任务拖到目标任务的中间区域，即可将所选任务批量设为其子任务。
- 🏷️ 项目标签
  - 创建或编辑任务时，可以搜索已有项目标签，也可以直接新建标签。
- 🍅 番茄钟
  - 修复手机端番茄钟悬浮窗默认 Mini 样式不生效的问题。

---

- 📋 Task sidebar
  - Drag any selected task onto the center of another task to make all selected tasks its subtasks.
- 🏷️ Project tags
  - Search for existing project tags or create new ones while creating or editing a task.
- 🍅 Pomodoro
  - Fixed an issue on mobile where the floating timer ignored the default Mini style.

## v7.3.8 / 20261220

- 🔗 块绑定
  - 修复手机端新建标题时，绑定块窗口遮挡标题层级和插入位置菜单，导致无法选择的问题。
  - 修复点击块绑定任务的项目分组标签无响应的问题。
- 🏷️ 项目看板
  - 支持在任务标签菜单中直接新建标签并添加到当前任务。
  - 修复手机端标签菜单选项留白过多的问题。
  - 修正归档和取消归档项目分组时的提示信息。
- 🌱 习惯
  - 编辑习惯时可直接新建文档或标题并绑定到该习惯。
  - 去掉习惯侧栏中累计和连续打卡天数后的冒号。

---

- 🔗 Block binding
  - Fixed an issue on mobile where the binding dialog covered the heading level and insertion position menus when creating a heading.
  - Fixed unresponsive project group labels on tasks linked to blocks.
- 🏷️ Project board
  - Create a tag from the task’s tag menu and apply it to the current task in one step.
  - Removed excess space in the tag menu on mobile.
  - Corrected notifications when archiving and restoring project groups.
- 🌱 Habits
  - Create and link a document or heading while editing a habit.
  - Removed the colons from the total and consecutive check-in counts in the habit sidebar.

## v7.3.7 / 20261219

- 📝 任务创建
  - 修复按 Esc 选中块后无法通过快捷键将其设为任务的问题，兼容新旧版本思源的块选择方式。
- 🔔 块提醒
  - 修复加密笔记本因写入任务书签导致块属性同步失败的问题，保留任务完成日期和其他自定义属性的同步。
- 🔄 滴答清单与数据同步
  - 首次同步已完成任务时回溯一年，后续增量补齐离线期间的记录，并保留已同步到本地的历史完成记录。

---

- 📝 Task creation
  - Fixed the shortcut for turning a block into a task after selecting it with Esc in both older and newer supported versions of SiYuan.
- 🔔 Block reminders
  - Fixed block attribute sync in encrypted notebooks by skipping task bookmark updates while continuing to sync completion dates and other custom attributes.
- 🔄 Dida365 and data sync
  - The first sync retrieves completed tasks from the past year. Later syncs catch up on tasks completed while offline and keep the completion history already stored locally.

## v7.3.6 / 20261216

- 🔄 滴答清单与数据同步
  - 修复拉取已完成任务失败后，项目看板中已完成任务全部消失的问题。同步时会保留受影响清单的本地完成记录，并正常更新新增和重新打开的任务。
  - 修复项目看板「今日完成」筛选遗漏滴答清单任务的问题，按本地时间判断完成日期。

---

- 🔄 Dida365 and data sync
  - Fixed completed tasks disappearing from project boards when Dida365 failed to return completion records. Sync now keeps previously completed tasks for affected lists while updating new and reopened tasks.
  - Fixed the “Completed Today” filter on project boards missing Dida365 tasks. It now uses the local completion date.

## v7.3.5 / 20261216

- 🔁 重复任务
  - 新增「按完成日期」重复方式，支持按天、周或月设置间隔。逾期任务会保留为待办，完成后从实际完成当天计算下一次日期，可跳过周末和节假日，也可设置重复结束条件。
- 🔄 滴答清单与数据同步
  - 修复双向同步任务的新建子任务在本地项目中不可见的问题。子任务会继承父任务在本地项目中的分组、里程碑和状态，同步时也会补齐旧子任务缺失的本地位置。
- 🔔 块提醒
  - 修复加密笔记本解锁后仍无法创建块提醒的问题，恢复块内容预览、绑定和跳转。

---

- 🔁 Recurring tasks
  - Added the “After Completion” recurrence option with daily, weekly and monthly intervals. Overdue tasks stay pending, and the next date is scheduled from the day you complete the task. You can skip weekends and holidays and set when the recurrence ends.
- 🔄 Dida365 and data sync
  - Fixed new subtasks of two-way synced tasks missing from local projects. Subtasks now inherit their parent's local group, milestone and status, and sync restores missing placement for existing subtasks.
- 🔔 Block reminders
  - Fixed an issue that prevented users from creating block reminders in unlocked encrypted notebooks. Block previews, binding and navigation now work after unlocking.

## v7.3.4 / 20261214

- 📋 项目看板
  - 修复修改任务日期后筛选结果没有立即更新的问题。例如，在「今天」筛选下把任务改到明天，卡片会自动从当前列表移除。
- 📝 任务侧栏
  - 修复从编辑器拖入一个或多个块创建任务后，卡片要手动刷新才显示的问题。符合当前筛选的任务会自动显示。

---

- 📋 Project boards
  - Fixed date filters failing to update immediately after a task's date changes. For example, moving a task to tomorrow now removes its card from the Today view automatically.
- 📝 Task sidebar
  - Fixed tasks created by dragging one or more blocks from the editor requiring a manual refresh to appear. Tasks that match the current filters now appear automatically.

## v7.3.3 / 20261212

- 🔄 滴答清单与数据同步
  - 在看板拖拽任务或编辑任务所属项目时，可在本地项目与滴答清单之间选择「转换」或「双向同步」。默认转换为目标项目的任务，选择双向同步则在两个项目中共享任务内容、完成状态和标签，各自保留看板分组。改选其他本地项目时，已有同步关系随之转移。
  - 支持双向同步任务标签。滴答清单的标签和颜色会同步到订阅项目，在思源为可写任务添加标签时优先复用滴答清单中的同名标签，缺少时自动创建。
  - 修复滴答清单同步时覆盖本地看板分组的问题。
- 📝 任务编辑与项目看板
  - 快捷提醒弹窗和日历支持将提醒转为子任务，默认用提醒备注作为标题，保留起止时间并继承父任务的项目和分类。在日历中可撤回转换，转换单次提醒不影响其他日期的重复提醒。
  - 任务编辑弹窗仅显示已选标签，可直接移除。点击「添加标签」可搜索并选择其他标签，按 Esc 或点击关闭按钮收起列表。
  - 项目看板右键菜单的「设置标签」支持搜索和滚动浏览，按回车即可选择搜索结果。
- 🍅 番茄钟
  - 独立窗口和悬浮窗的「更多」菜单支持切换完整、Mini 和 Dock 样式，不影响默认设置。Dock 栏默认单击恢复，也可改为双击恢复。
  - 短休息和长休息可分别开启倒计时弹窗，默认均关闭，手动开始和自动切换休息时均生效。
  - 「更多」菜单显示随机微休息的开关状态。微休息弹窗可隐藏关闭按钮，倒计时结束后自动关闭。
  - 移除清除专注目标按钮，修复部分设置项显示 `undefined` 的问题。
- 📅 习惯
  - 日历中的习惯达标后才会淡化并给标题加删除线，提醒时段结束但尚未达标时保持正常显示。
  - 习惯侧栏优先在同一行显示循环规则和提醒时间，空间不足时自动换行。隐藏起始日期，保留已设置的结束日期。
  - 修复手机端重复注册习惯提醒导致重复通知的问题。

---

- 🔄 Dida365 and data sync
  - When dragging a task or changing its project between SiYuan and Dida365, choose whether to convert it to a task in the destination project (default) or enable two-way sync. Linked tasks share content, completion status and tags while keeping separate board groups. Choosing another local project moves the existing link.
  - Dida365 tags and colors now sync to subscribed projects. Adding a tag to a writable task in SiYuan reuses a matching Dida365 tag or creates one if needed. Removing a tag also updates the task in Dida365.
  - Fixed Dida365 sync overwriting local board groups.
- 📝 Task editing and project boards
  - Convert a reminder into a subtask from the quick reminder dialog or calendar. The subtask uses the reminder note as its default title, keeps the start and end times, and inherits the parent’s project and category. Calendar conversions can be undone and leave other occurrences intact.
  - The task editor shows only assigned tags, which you can remove directly. Open Add Tag to search for more tags, then press Esc or click the close button to dismiss the list.
  - Search and scroll through tags in the board’s Set Tags context menu. Press Enter to select a result.
- 🍅 Pomodoro
  - Switch between full, Mini and Dock layouts from the More menu in the standalone or floating window without changing the default layout. Restore from the Dock with a single click (default) or a double-click.
  - Enable countdown pop-ups separately for short and long breaks. Both are off by default and work for manual and automatic breaks.
  - The More menu shows whether random microbreaks are enabled. You can hide the close button and let the microbreak pop-up close when the countdown ends.
  - Removed the button for clearing the focus target and fixed `undefined` appearing in some settings.
- 📅 Habits
  - Calendar habits dim and show a struck-through title only after you reach the goal. Unfinished habits keep their normal appearance after the reminder period ends.
  - The habit sidebar keeps recurrence and reminder times on one line when space allows. It hides the start date and still shows the end date when set.
  - Fixed duplicate mobile notifications caused by scheduling the same habit reminder more than once.

## v7.3.2 / 20261206

- 🔔 提醒与通知
  - 任务提醒规则新增「时间段任务全局提前提醒」，支持多选 5 分钟前至 1 周前共 9 项预设，覆盖普通、跨天、重复及移动实例，排除全天任务与已同步滴答清单提醒规则的任务，并同步纳入移动端系统定时通知。
  - 修复已结束或未开始的习惯仍会触发提醒的问题。
- 🔄 滴答清单与数据同步
  - 修复滴答清单订阅任务不触发提醒的问题，同步滴答的全天、提前及截止提醒并保留插件内额外设置的提醒，同时纳入移动端系统定时通知。
  - 完善可写滴答清单任务的子任务操作：支持在任务详情中行内新建子任务、在项目看板右键新建子任务，以及在桌面端和移动端看板中拖拽任务成为子任务并同步写回；修复已有父任务在详情中被误报已删除的问题。
  - 修复保存任务时覆盖思源刚同步数据的问题：写入前等待已开始的同步并合并最新磁盘数据，拦截同字段冲突与对已删除任务的编辑，避免未修改的备注被旧数据回写。
- 🍅 番茄钟与习惯
  - 独立番茄钟窗口支持在思源桌面快捷键设置中配置全局开关快捷键，隐藏窗口时继续计时，关闭顶栏按钮后仍可使用。
  - 番茄专注支持选择和切换习惯，并支持按习惯分组筛选，筛选逻辑与习惯侧栏保持一致（[#366](https://github.com/Achuan-2/siyuan-plugin-task-note-management/pull/366)）。
  - 习惯提醒支持跨日时段（结束时间早于开始时间时自动按次日处理并在日历视图中跨日展示与调整），并新增独立的跳过周末、跳过节假日及跳过或顺延至下一个可用日配置，同步作用于习惯侧栏、日历、统计、番茄选择器及提醒通知。
  - 习惯侧栏的周打卡支持显示最近 7 天（[#365](https://github.com/Achuan-2/siyuan-plugin-task-note-management/pull/365)），并支持在日期与星期显示之间切换，标准视图与极简视图共用该设置。
  - 习惯侧栏的「今日待打卡」支持按设置显示无固定频率习惯（[#367](https://github.com/Achuan-2/siyuan-plugin-task-note-management/pull/367)）。
- 📅 日历、看板与四象限
  - 日历视图的习惯显示设置新增「仅在时间轴显示」选项，开启后仅在日、周和多日时间轴视图展示定时习惯。
  - 优化项目看板状态页签勾选完成任务时的局部刷新，避免触发全量重载。
  - 加快四象限视图加载速度，并将四个象限标题图标统一为白色描边 SVG。
- 📱 移动端与弹窗
  - 修复分类管理弹窗在手机端无法向下滑动列表的问题，保留上下箭头排序与刷新后的滚动位置。
  - 修复过滤器管理弹窗在手机端无法长按删除过滤器的问题，支持正常滑动列表、按住拖动排序与持续长按触发删除确认。

---

- 🔔 Reminders and notifications
  - Added "Global advance reminders for timed tasks" under task reminder rules, supporting multiple selections across 9 presets from 5 minutes to 1 week before start time for regular, multi-day, recurring and moved task instances (excluding all-day tasks and tasks synced with Dida365 reminder rules), including mobile scheduled notifications.
  - Fixed ended or not-yet-started habits still triggering reminders.
- 🔄 Dida365 and data sync
  - Fixed Dida365 subscribed tasks not triggering reminders by syncing all-day, advance and due reminders while preserving extra plugin reminders, and including them in mobile scheduled notifications.
  - Improved subtask support for writable Dida365 lists: create subtasks inline in task details or from the project board context menu, drag and drop tasks onto cards on desktop and mobile boards to nest them as subtasks and sync back, and fixed existing parent tasks being misreported as deleted in details.
  - Prevented task saves from overwriting freshly synced SiYuan data by waiting for in-progress syncs, merging changes with the latest disk data, blocking same-field conflicts and edits to deleted tasks, and avoiding rewriting untouched notes.
- 🍅 Pomodoro and habits
  - Added a configurable desktop global shortcut in SiYuan keymap settings to toggle the standalone Pomodoro window while keeping the timer running when hidden, even if the top bar button is disabled.
  - Added support for choosing and switching habits in Pomodoro focus sessions, with habit group filtering consistent with the habit sidebar ([#366](https://github.com/Achuan-2/siyuan-plugin-task-note-management/pull/366)).
  - Added cross-day reminder time support for habits (automatically spanning into the next day when the end time is earlier than the start time, with cross-day display and editing in the calendar view) and per-habit options to skip weekends or holidays with skip or postpone behavior across the habit sidebar, calendar, statistics, Pomodoro picker and reminders.
  - Added an option to show the last 7 days in weekly check-ins on the habit sidebar ([#365](https://github.com/Achuan-2/siyuan-plugin-task-note-management/pull/365)), and support switching weekly check-in labels between dates and weekdays across both standard and mini views.
  - Added an option to include habits with no fixed frequency in today's pending list on the habit sidebar ([#367](https://github.com/Achuan-2/siyuan-plugin-task-note-management/pull/367)).
- 📅 Calendar, project boards and Eisenhower matrix
  - Added a "Show only in timeline" option under calendar habit display settings to display timed habits only in day, week and multi-day timeline views.
  - Avoided full reloads when checking off tasks under status tabs on project boards.
  - Improved Eisenhower matrix loading speed and unified quadrant header icons with white outline SVGs.
- 📱 Mobile and dialogs
  - Fixed the category management dialog being unable to scroll down on mobile, while preserving arrow-button reordering and scroll position after updates.
  - Fixed the filter management dialog being unable to delete filters via long press on mobile, restoring list scrolling alongside long-press drag reordering and hold-to-delete confirmation.

## v7.3.1 / 20261122
- 🐛 修复滴答清单重复实例完成后同步后复原
- ⚡ 加快项目看板冷启动首屏加载速度


## v7.3.0 / 20261121

- 🔄 日历订阅与同步
  - 支持同步滴答清单任务，所选清单自动成为订阅项目的分组。
  - CalDAV 新增 iCloud 预设，默认启用双向同步，并改善标准 CalDAV 服务兼容性。
  - 修复保存任务时误触发滴答清单和 CalDAV 全量更新历史任务导致 HTTP 429 限流的问题。
  - 任务侧栏的更多菜单新增“更新订阅日历”入口。
- ✏️ 任务编辑
  - 任务备注改用精简版思源编辑器，较长备注按需独立存储，备注引用的附件可免于被思源的未引用资源清理误删。
  - 子任务页签移至任务详情旁，支持行内创建和编辑标题、回车连续录入、拖放或 Tab / Shift+Tab 调整层级，以及多选批量删除。
  - 子任务独立保存排序设置，修复按完成时间升序排列的问题。
  - 任务编辑弹窗支持选择父任务。
  - 子任务详情隐藏与父任务相同的分类、标签和里程碑，看板也省略与父任务相同的里程碑。
  - 修复编辑任务的项目或分组时旧数据覆盖最新任务列表的问题。
  - 修复智能日期识别将数字农历日期误判为公历的问题。
- 📋 任务视图与项目看板
  - 任务与习惯侧栏支持极简视图，任务可查看日期和详情，习惯可查看打卡状态与进度。
  - 四象限支持独立保存多条件排序，可按项目分组或在象限内统一排序，清空排序后可手动重排。
  - 任务侧栏支持清空单选排序。
  - 项目看板的手动排序支持升序和降序。
  - 项目看板分组页签默认显示未完成任务数。
  - 项目状态可设为默认隐藏，所属项目可不在全部项目显示。
  - 看板里程碑筛选保留暂无任务的里程碑。
  - 看板任务列表滚动接近底部时自动加载，并跳过视口外卡片的绘制，减少长列表的渲染开销。
  - 任务卡片默认用边框标示优先级。
  - 修复标题中的长链接撑破看板卡片的问题。
  - 改善移动端项目管理、项目看板和日历的长按操作，包括拖动、打开菜单和调整日历任务时长。
- 📅 日历与 ICS
  - 修复日历打开时未应用已保存的任务状态筛选的问题。
  - 修复日历中每日番茄专注时长的图标和文字意外换行的问题。
  - ICS 提醒导出遵循任务完成状态和显示设置。
  - 可在设置中启用任务管理菜单的 ICS 快捷上传入口。
- 🍅 番茄钟与习惯
  - 桌面端可从顶栏开关独立番茄钟窗口，移动端新增应用内悬浮番茄钟入口。点击番茄钟标题可新建任务或选择未完成任务。
  - 番茄钟的更多菜单支持切换随机微休息，并同步全局设置，切换时保留当前计时。
  - 改善习惯侧栏和周、月统计视图的打卡显示与操作。
- ⚡ 性能
  - 优化插件启动与侧栏首屏加载，缩减内核构建产物体积。
- 📌 兼容性
  - 最低支持思源笔记 3.8.11。

---

- 📌 Compatibility
  - Requires SiYuan Note 3.8.11 or later.
- 🔄 Calendar subscriptions and sync
  - Sync multiple Dida365 lists with an API token and turn selected lists into groups in the subscription project. New subscription projects follow the Dida365 task order by default. Existing projects retain their sort settings.
  - Create tasks in SiYuan and sync them to Dida365 or other writable subscriptions.
  - Sync SiYuan block bindings between SiYuan and Dida365 tasks, and follow links in task-card titles.
  - Fix bulk deletion of Dida365 tasks from project boards so deletions sync to Dida365. Tasks that could not be deleted due to errors or rate limits remain in the list.
  - Add an iCloud preset for CalDAV with two-way sync enabled by default, and improve compatibility with standard CalDAV servers.
  - Prevent task saves from updating all historical Dida365 and CalDAV tasks and hitting HTTP 429 rate limits.
  - Add an action to refresh calendar subscriptions from the task sidebar's More menu.
- ✏️ Task editing
  - Use a lightweight SiYuan editor for task notes and store longer notes separately as needed. Protect attachments referenced by task notes from SiYuan's unused-asset cleanup.
  - Move the Subtasks tab beside task details and support inline creation and title editing, consecutive entry with Enter, nesting by drag and drop or Tab / Shift+Tab, and bulk deletion.
  - Save subtask sort settings independently and fix sorting by ascending completion time.
  - Select a parent task in the task editor.
  - Hide a subtask's category, tags and milestone in task details when they match its parent's. Project boards also omit identical milestones.
  - Fix stale data overwriting the latest task list when changing a task's project or group.
  - Fix smart date parsing that misread numeric lunar dates as Gregorian dates.
- 📋 Task views and project boards
  - Add mini views to the task and habit sidebars, with access to task dates and details and to habit check-in status and progress.
  - Save multi-criteria sorting independently in the Eisenhower matrix, group by project or sort across each quadrant, and clear sorting to reorder tasks manually.
  - Allow clearing the single sort criterion in the task sidebar.
  - Support ascending and descending manual sorting on project boards.
  - Show unfinished task counts on project board group tabs by default.
  - Allow project statuses to be hidden by default.
  - Keep milestones with no tasks in the board's milestone filter.
  - Load more board tasks as scrolling approaches the bottom and skip painting offscreen cards to reduce rendering work in long lists.
  - Use borders as the default priority indicator on task cards.
  - Prevent long links in task titles from stretching board cards.
  - Improve long-press interactions in project management, project boards and calendars on mobile, including dragging, opening menus and adjusting calendar task durations.
- 📅 Calendar and ICS
  - Apply the saved task status filter when opening the calendar.
  - Keep the daily Pomodoro focus-time icon and text together in the calendar.
  - Respect task completion and visibility settings when exporting ICS reminders.
  - Add an opt-in ICS upload shortcut to the task management menu.
- 🍅 Pomodoro and habits
  - Toggle the standalone Pomodoro window from the desktop top bar or open the in-app floating timer on mobile. Click the timer title to create a task or pick an unfinished one.
  - Toggle random micro-breaks from the Pomodoro More menu and update the global setting while the current timer continues.
  - Improve check-in display and controls in the habit sidebar and weekly and monthly statistics.
- ⚡ Performance
  - Improve plugin startup and initial sidebar loading, and reduce the kernel bundle size.

## v7.2.2 / 20261114

- 🍅 番茄钟
  - 优化补录、编辑和删除记录的响应速度，仅刷新受影响日期并在后台同步任务与块属性，避免重复读写及重复提交。
  - 修复内核插件启动失败及内核不可用时保存记录前长时间重试等待的问题，保留安全的前端保存回退。
- 🔗 任务绑定块
  - 绑定块被删除后跳过无效同步，避免弹出块或文档树不存在的错误，保留任务与番茄记录并支持块恢复后继续同步。

---

- 🍅 Pomodoro
  - Improve responsiveness when adding, editing and deleting sessions by refreshing only affected dates and synchronizing tasks and block attributes in the background, avoiding redundant reads, writes and duplicate submissions.
  - Fix kernel plugin startup failures and lengthy retries before saving sessions when the kernel is unavailable, while retaining the safe frontend save fallback.
- 🔗 Bound task blocks
  - Skip synchronization when a bound block has been deleted to prevent missing-block and missing-tree errors, preserving tasks and Pomodoro records and resuming synchronization after the block is restored.

## v7.2.0 / 20261113

- ✨ 任务侧栏与编辑
  - 支持按项目、分类、日期或优先级分组任务，支持计数、折叠及今日视图两级分组，项目分组与排序遵循文件夹顺序。
  - 支持双击侧栏任务打开编辑弹窗。
  - 任务编辑弹窗支持删除任务及全部子任务，并可撤回删除操作。
  - 侧栏与项目看板统一使用相对日期显示完成时间。
  - 任务支持创建副本
- ✨ 项目管理与看板
  - 项目侧栏的文件夹视图与状态视图合并，支持独立设置日期、任务数量、番茄与专注时间、进度的显示，默认隐藏任务数量及番茄统计。
  - 完善项目统计显示，补充开始日期与已开始天数，并采用项目配置的状态名称和图标。
  - 项目侧栏支持复制项目为副本
  - 看板里程碑筛选支持单选、多选及筛选状态记忆，默认单选。
  - 项目标签样式优化：参考GitHub，文字根据背景自动切换黑白颜色。
  - 修复项目专注时间统计未显示的问题。
  - 修复新建任务未立即显示默认里程碑的问题。
  - 修复看板完成子任务后滚动位置跳动的问题。
  - 修复完成子任务后父任务被意外折叠的问题。
  - 修复表单初始化期间保存导致所属项目被清空的问题。
- ✨ 日历视图
  - 重整显示设置为默认折叠的功能分组，侧栏也可打开，浮层自适应可用空间并支持滚动。
  - 跨天任务与重复任务显示限制改为“不限制 / 限制”选择，仅在限制时显示数值输入。
  - 项目与分类筛选统一通过筛选按钮打开，仅在启用对应筛选后显示控件。
- ✨ 手机端
  - 项目看板支持长按拖动任务排序和调整父子层级，拖动时自动进行横向与纵向边缘滚动。
  - 日历周期与视图样式选择统一使用思源菜单，优化工具栏窄屏布局。
  - 优化任务快捷窗口，页签支持长按拖动排序并记忆顺序。
  - 修复任务快捷按钮遮挡键盘工具栏的问题。
  - 优化插件设置面板的高度与内容区间距。
- ✨ 习惯打卡
  - 习惯侧栏支持右键归档与取消归档。
  - 习惯侧栏默认显示一周打卡情况。
  - 周视图与补打卡视图高亮今日日期。
- 🎨 番茄钟与界面
  - 番茄钟背景音量入口移入更多菜单。
  - 正计时与倒计时切换入口移入状态菜单。
  - 统一右键菜单、任务详情、设置、统计及番茄钟等界面的 SVG 图标，保留里程碑、分类和习惯的自定义 emoji。
  - 任务完成复选框统一为绿底白勾。
  - 修复随机微休息结束时停止番茄钟背景音的问题。
  - 修复笔记内番茄统计图标错位的问题。
- 🎨 通知与其他设置
  - 邮箱与 Webhook 通知关闭时收起对应配置。
  - 修复未启用 SMTP 时仍请求邮件服务并报错的问题。
  - 七牛云 ICS 配置新增外链域名提示。
- 💎 会员功能
  - 过滤器管理和手机任务快捷窗口调整为会员功能。

---

- ✨ Task sidebar and editor
  - Group tasks by project, category, date or priority, with counts, collapsible headers and nested Today groups, following folder order for project grouping and sorting.
  - Open the task editor by double-clicking a sidebar task.
  - Delete a task and all its subtasks from the task editor, with undo support.
  - Use consistent relative completion dates in the sidebar and project boards.
  - Fix parent tasks unexpectedly collapsing after a subtask is completed.
  - Prevent saving during form initialization from clearing the task's project.
- ✨ Project management and boards
  - Unify the project sidebar, selector and statistics around folder views, with custom status filtering in the selector and removal of the sidebar's In Progress switch.
  - Independently control dates, task counts, Pomodoro statistics and progress in the project sidebar, hiding task counts and Pomodoro statistics by default.
  - Improve project statistics with start dates, elapsed days and configured status names and icons.
  - Support single or multiple milestone selection and remember board filters, defaulting to single selection.
  - Edit tags from tag submenus and automatically refresh affected boards after changes.
  - Use solid capsule tags with hash prefixes and automatically choose black or white text based on the background.
  - Fix missing project focus-time statistics.
  - Show the default milestone immediately on newly created tasks.
  - Fix board scroll positions jumping after completing subtasks.
- ✨ Calendar
  - Reorganize display settings into collapsed feature groups, also accessible from the sidebar, with a responsive, scrollable popup.
  - Use Unlimited and Limited choices for multi-day and recurring task limits, showing numeric inputs only when limited.
  - Open project and category filters from a shared button and show their controls only when active.
- ✨ Mobile
  - Long-press board tasks to reorder them or adjust parent-child relationships, with horizontal and vertical edge scrolling.
  - Use SiYuan menus for calendar period and view-style selection and improve the narrow-screen toolbar layout.
  - Improve the task shortcut window to fill the available screen by default and remember tab order after long-press reordering.
  - Prevent the task shortcut button from overlapping the keyboard toolbar.
  - Improve the settings panel height and content spacing.
- ✨ Habits
  - Archive and unarchive habits from the sidebar context menu.
  - Show weekly check-ins in the habit sidebar by default.
  - Highlight today's date in weekly and past check-in views.
- 🎨 Pomodoro and interface
  - Move background volume controls into the More menu.
  - Move count-up and countdown switching into the phase menu.
  - Unify SVG icons across context menus, task details, settings, statistics and Pomodoro views, preserving custom milestone, category and habit emoji.
  - Use green backgrounds and white ticks for completed task checkboxes.
  - Keep Pomodoro background audio playing when a random micro-break ends.
  - Fix misaligned Pomodoro statistics icons inside notes.
- 🎨 Notifications and other settings
  - Collapse email and Webhook configuration when their notifications are disabled.
  - Avoid requesting the mail service and reporting errors when SMTP is disabled.
  - Handle empty reminder and email-list responses.
  - Add an external-domain hint for Qiniu ICS configuration.
  - Make filter management and the mobile task shortcut window VIP features.

## v7.1.13 / 20261109

- 🐛 番茄钟：修复没有历史记录时补录、开始番茄钟或正计时及保存记录失败的问题，兼容 Windows 中英文文件和目录缺失提示；读取异常时继续保护已有数据。

---

- 🐛 Pomodoro: fix failures when adding past sessions, starting Pomodoro or count-up timers, and saving sessions without existing history. Handle missing files and directories reported in English or Chinese on Windows, while continuing to protect existing data on read errors.

## v7.1.12 / 20261108

- ✨ 任务撤回：任务侧栏和项目看板的完成、取消完成、放弃及批量状态操作新增底部撤回提示；日历、四象限、块绑定任务、文档任务和子任务弹窗支持删除撤回，覆盖重复实例及关联子任务。
- ⚡ 撤回体验：减少普通本地任务撤回时的重复读盘、订阅扫描和番茄记录重载；保存成功后及时反馈，块属性、徽章和通知在后台更新，并保留其他任务和无关编辑。
- ✨ 移动端任务侧栏：支持长按任务卡片后拖动排序和调整层级。
- 🎨 子任务显示：侧栏与项目看板默认折叠已完成子任务的下级任务，手动展开在当前视图中保留。
- 🎨 番茄钟：新增独立状态切换入口，可直接选择工作、短休息和长休息；整理“更多”菜单，块绑定任务菜单支持开始番茄钟。
- 🐛 番茄钟提示音：改进结束弹窗的跨窗口声音响应，避免重复播放和关闭后补播；新增结束提示音循环开关，默认仅播放一次。
- ⚡ 订阅同步：按实际变动刷新相关数据，避免订阅同步触发无关的习惯数据重载，并减少内容未变化时的写入和刷新。

---

- ✨ Task undo: added a bottom undo prompt for completion, reopening, abandonment and batch status changes in the task sidebar and project boards. Calendar, Eisenhower matrix, block-bound tasks, document tasks and subtask dialogs support undoing deletions, including recurring instances and affected subtasks.
- ⚡ Undo responsiveness: reduced repeated disk reads, subscription scans and Pomodoro record reloads when undoing local task actions. Provide feedback after saving while updating block attributes, badges and notifications in the background, and preserve other tasks and unrelated edits.
- ✨ Mobile task sidebar: long-press task cards to drag them, reorder tasks and adjust their hierarchy.
- 🎨 Subtasks: collapse descendants of completed subtasks by default in the sidebar and project boards, while retaining manual expansion within the current view.
- 🎨 Pomodoro: added a separate phase switcher for work, short breaks and long breaks; reorganized the More menu and added Pomodoro actions to the block-bound task menu.
- 🐛 Pomodoro sounds: improved cross-window audio responsiveness for completion popups and prevented duplicate or late playback after closing. Added an end-sound loop setting, disabled by default so sounds play once.
- ⚡ Subscription sync: refresh only data affected by actual changes, avoid reloading unrelated habit data after subscription sync, and reduce writes and refreshes when content is unchanged.

## v7.1.10 / 20261105

- ⚡ 插件启停：将 ICS 云端同步移出启动等待流程，延迟预热非必要数据，并行加载分类与项目；禁用时及时释放面板、监听器和定时任务，避免异步操作重新创建资源。
- ⚡ 重复任务：直接从查询区间生成实例，减少长历史任务启动时的逐日回溯，保留跳过日期顺延、农历和实例状态等行为。
- 🐛 番茄钟：修复记录目录尚未创建时任务面板无法加载的问题，兼容旧版单文件记录；读取异常时保留历史数据，任务和习惯列表继续加载并支持后续重试。

---

- ⚡ Plugin lifecycle: move ICS cloud sync out of the startup wait path, defer nonessential data warm-up, and load categories and projects in parallel. Release panels, listeners and timers when disabling the plugin, and prevent pending operations from recreating resources.
- ⚡ Recurring tasks: generate instances from the requested date range to reduce day-by-day scans of long task histories, while preserving skipped-date postponement, lunar-calendar rules and instance states.
- 🐛 Pomodoro: fix task panels failing to load before the records directory exists, and retain compatibility with legacy single-file records. Preserve historical data on read errors and continue loading task and habit lists with support for later retries.

## v7.1.9 / 20261104

- ✨ 项目看板：支持拖动分组页签调整顺序，页签保持单行并支持横向滚动。
- 🎨 项目看板：分组内状态支持看板、页签和列表布局，根据外层布局调整可选项，并缩小工具栏与页签之间的留白。
- ⚡ 任务视图：减少侧栏和看板的重复查询、任务层级计算及番茄统计扫描；日历增量更新事件并合并刷新请求，完善视图关闭后的资源清理。
- ⚡ 番茄钟：按日期增量更新统计，按需加载记录明细，减少历史数据读取和缓存开销。
- 🐛 番茄钟：改进并发写入、失败恢复与旧记录冲突检测，防止陈旧编辑覆盖记录或恢复已删除的会话。
- 🐛 番茄钟：分离记录存储日期与逻辑日统计，调整日界限时保留历史文件位置，修复周统计重复应用日界限的问题。
- 🐛 声音设置：增加上传结果与文件回读校验，修复同名覆盖后使用旧缓存、重新上传的已删除声音仍被隐藏及试听失败无提示的问题；读取失败后不再直接访问私有存储路径。

---

- ✨ Project boards: reorder group tabs by dragging; keep tabs on one line with horizontal scrolling.
- 🎨 Project boards: choose board, tab or list layouts for statuses within groups, adapt available options to the outer layout, and reduce spacing between the toolbar and tabs.
- ⚡ Task views: reduce repeated sidebar and board queries, hierarchy calculations and Pomodoro scans; update calendar events incrementally, merge refresh requests, and release resources when views close.
- ⚡ Pomodoro: update statistics incrementally by date and load session details on demand to reduce historical reads and cache overhead.
- 🐛 Pomodoro: improve concurrent writes, failure recovery and stale-edit conflict detection to prevent overwriting records or restoring deleted sessions.
- 🐛 Pomodoro: separate storage dates from logical-day statistics, preserve historical file locations when changing the day boundary, and fix the day boundary being applied twice in weekly statistics.
- 🐛 Sound settings: validate upload results and stored files; fix stale audio after overwriting a file, reuploaded sounds remaining hidden, and missing preview error messages. Failed reads no longer fall back to direct private-storage URLs.

## v7.1.8 / 20261031

- ✨ 任务侧栏：新建任务自动填入当前筛选项对应的日期和日期范围，无日期筛选保持留空；粘贴新建同步跟随筛选日期。
- ✨ 项目看板：支持跨项目页签和看板拖动任务，修复跨项目操作时旧快照覆盖任务、新建任务未选中自定义状态的问题。
- 🎨 项目看板：优化分组和状态页签，支持配置任务数量显示，新建任务跟随当前页签。
- ✨ 番茄钟：支持桌面独立窗口全屏及迷你模式全屏布局，可设置独立窗口默认样式；点击番茄钟和正计时入口后直接开始计时。
- 🎨 番茄钟：优化音量面板、设置入口、修改时长和状态切换菜单，统一桌面菜单样式，修复菜单关闭与二级菜单展开问题。
- 🐛 番茄钟：修复手机端迷你窗口布局、边框裁切和层级问题，调整迷你模式字号；打开设置时唤起思源窗口。
- 🎨 统一插件拖拽抓手样式，修复 Ctrl 点击任务备注误打开弹窗的问题。

---

- ✨ Task sidebar: prefill new tasks with the active filter's dates and date range, leave dates empty for the no-date filter, and apply the filtered date when creating tasks from pasted text.
- ✨ Project boards: drag tasks across project tabs and boards; fixed stale snapshots overwriting cross-project changes and new tasks missing custom statuses.
- 🎨 Project boards: refined group and status tabs, added configurable task counts, and made new tasks follow the active tab.
- ✨ Pomodoro: added fullscreen layouts for desktop and mini windows, a default standalone window style setting, and immediate start from Pomodoro and count-up entries.
- 🎨 Pomodoro: improved volume controls, settings access, duration editing and status menus; unified desktop menus and fixed menu dismissal and submenu expansion.
- 🐛 Pomodoro: fixed mobile mini-window layout, border clipping and stacking, adjusted its font size, and brought SiYuan to the foreground when opening settings.
- 🎨 Unified drag handles throughout the plugin and fixed Ctrl-clicking task notes opening a dialog unintentionally.

## v7.1.7 / 20261029

- ✨ 任务列表：新增“父任务列表项完成时自动勾选子任务”设置，开启后勾选文档中的父任务列表项会自动完成其下所有层级的子任务列表项；取消勾选父项不改变子项状态。
- 🐛 块绑定：修复思源 v3.8.9 中通过“新建文档”绑定任务时出现 `document metadata is not ready` 的问题，支持逐级创建缺失父文档，并兼容旧版思源。
- 🎨 块绑定：提交期间防止重复点击，失败时显示错误提示，保留对话框及填写内容。

---

- ✨ Task lists: added an option to automatically complete all nested child task list items when their parent is checked in a document. Unchecking the parent leaves child states unchanged.
- 🐛 Block binding: fixed `document metadata is not ready` when creating a document to bind a task in SiYuan v3.8.9. Missing parent documents are created one level at a time, with a fallback for older SiYuan versions.
- 🎨 Block binding: prevent duplicate submissions and show errors while keeping the dialog and entered content available.

## v7.1.6 / 20261025
- 🎨 随机微休息系统通知改为静默并使用自定义提示音
- 🎨 任务列表排序设置项移到任务笔记最下方
- 🐛 修复电脑端自动模式下番茄钟结束、休息结束提示音被立即停止的问题。

## v7.1.5 / 20261024

- ✨ 任务列表：新增“任务排序”子菜单，支持将已完成任务置顶或置底；支持全局自动排序和列表单独开关，连续勾选后合并整理，新完成任务置底时追加到已有完成任务之后。
- 🎨 任务卡片：任务侧栏隐藏子任务与父任务相同的项目和分类，项目看板隐藏重复分类，减少重复信息。
- 🎨 习惯通知：新增番茄钟按钮，可从通知直接开始专注。
- ⚡ 编辑性能：减少普通正文编辑时的全文扫描和 HTML 解析，合并重复刷新，并在关闭文档时释放监听和延迟任务。
- 🐛 番茄钟：修复结束弹窗关闭后提示音仍持续循环的问题。
- 🐛 习惯统计：修复周视图打卡后年视图未同步刷新的问题。

---

- ✨ Task lists: added a Task Sorting submenu to move completed tasks to the top or bottom. Supports global automatic sorting and per-list overrides, batches consecutive check-offs, and appends newly completed tasks after existing completed tasks when sorting to the bottom.
- 🎨 Task cards: hide project and category badges shared by a subtask and its parent in the task sidebar, and hide duplicate category badges on project boards.
- 🎨 Habit notifications: added a Pomodoro button to start a focus session directly from a notification.
- ⚡ Editing performance: reduced full-document scans and HTML parsing during ordinary text editing, merged redundant refreshes, and released observers and pending timers when documents close.
- 🐛 Pomodoro: fixed notification audio continuing to loop after the completion dialog was closed.
- 🐛 Habit statistics: fixed the yearly view not refreshing after a check-in in the weekly view.

## v7.1.4 / 20261010
- 🎨 日历视图：支持显示番茄钟每日总专注时长
- 🎨 webhook：使用内核来调用webhook，docker部署不需要打开服务器也能进行通知
- 🎨 webhook：全天任务通知不截断
- 🎨 消息通知：支持邮箱通知
- 🎨 性能优化：基于内核 Croner 调度提醒
- 🎨 习惯打卡：编辑每日打卡记录弹窗优化，支持查看周打卡数据，支持多选打卡项进行批量打卡
- 🎨 习惯打卡：新增“按打卡次数或番茄时长”目标，可同时设置次数和时长，任一达标即完成
- 🎨 习惯打卡：支持设置无固定频率习惯，便于用打卡记录一些事项
- 🎨 支持为数据库条目创建任务和进行番茄钟：在数据库条目右键菜单中可以选择“设置任务”或“开始番茄钟”，支持绑定块条目和独立条目；多选条目可批量设置任务。独立条目自动填入标题和数据库条目链接。
- 🎨 习惯通知和任务电脑端系统通知可以点击直接打卡、完成任务以及开启番茄钟
- 🎨 MCP：项目管理创建/更新项目支持绑定块
- 🔥 移除移动端同步时通知计划未变化的提示
- 🐛 避免通知状态与 ICS 检查无变化写入导致持续同步
- 🐛 STTools插件会错误将本插件的日历视图中的跨天任务进行屏蔽
- 🐛 防止任务和设置读取异常后被空数据覆盖

## v7.1.3 / 20261008

- 🎨 所有重复实例删除时可选择是否保留已完成实例
- 🎨 任务侧栏：优化原地编辑更新
- 🐛 企业微信webhook没有成功通知
- 🐛 MCP调用工具，没有及时获取最新数据

## v7.1.2 / 20260926

- 🎨 mcp：支持批量新建任务，以及给已有任务新建子任务
- 🎨 任务侧栏：编辑备注原地更新
- 🎨 任务侧栏：支持便捷创建每日可做任务：如果拖动块到每日可做header，或者每日可做任务的上下方，则变为每日可做
- 🎨 番茄钟：电脑端番茄钟全局窗口打开速度优化
- 🎨 日历视图：任务排序优化，已完成的全天任务放在未完成全天任务下方
- 🎨 日期识别优化：输入“周一做xxx”，会自动判断未来最近的周一日期
- 🎨 习惯侧栏支持设置显示一周打卡情况
- 🎨 任务编辑：重复实例跳过日期支持选择顺延/跳过
- 🎨 习惯编辑：已放弃的习惯复选框放在结束日期后

## v7.1.1 / 20260915

- 🎨 优化任务列表显示，适配思源v3.8.4，插件不再修改任务列表样式
- 🔥 移除任务列表项右键菜单添加的「任务状态设置」，思源v3.8.4官方已支持

## v7.1.0 / 20260913

- 🎨 任务侧栏：任务设置自定义进度条时，可直接拖动调整进度条的进度
- 🎨 任务侧栏：每日可做和今日忽略分组显示
- 🎨 项目侧栏：项目右键支持复制项目看板Markdown链接，可以将项目看板链接存放在思源文档或者外部应用快捷打开
- 🎨 习惯侧栏支持设置打卡天数显示是连续天数还是已打卡天数
- 🎨 习惯日历视图：添加显示设置按钮，支持自定义习惯相关显示设置
- 🎨 习惯日历视图：习惯实际打卡标题前显示习惯打卡emoji
- 🎨 习惯日历视图：添加习惯统计视图查看按钮
- 🎨 统计视图：优化手机端显示
- 🎨 统计视图：任务统计从统计时长改为统计任务数
- 🐛 浏览器端：修复下载节假日日历 CORS 导致的一直提示下载 ([#351](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/351))
- 🐛 修复拖动任务到侧栏，无法创建任务

---

- 🎨 Task sidebar: custom progress bars in task settings can now be adjusted directly by dragging
- 🎨 Task sidebar: grouped "Available Today" and "Ignored Today" tasks separately
- 🎨 Project sidebar: added a right-click option to copy a project's Kanban Markdown link, allowing it to be saved in a SiYuan document or an external app for quick access
- 🎨 Habit sidebar: added an option to display either the current streak or the total number of check-in days
- 🎨 Habit calendar view: added a display settings button for customizing habit-related display options
- 🎨 Habit calendar view: display the habit check-in emoji before actual check-in event titles
- 🎨 Habit calendar view: added a button to open the habit statistics view
- 🎨 Statistics view: optimized the mobile layout
- 🎨 Statistics view: changed task statistics from tracked duration to task count
- 🐛 Browser: fixed repeated download prompts caused by CORS errors when downloading holiday calendars ([#351](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/351))
- 🐛 Fixed an issue where dragging a task to the sidebar failed to create the task

## v7.0.15 / 20260903

- 🎨 日历视图: 支持不显示习惯实际打卡时间
- 🎨 国外用户接入Waffo Pancake支付
- 🐛 修复项目看板新建任务，同时填写任务备注，任务备注没有被保存，需要重新编辑再填写备注
- 🐛 番茄钟有时候工作声音没有响
- 🌐 i18n 优化

---

- 🎨 Calendar view: supports hiding the actual habit check-in time
- 🎨 Integrated Waffo Pancake payment for overseas users
- 🐛 Fixed issue where task remarks entered when creating a task on the project board were not saved, requiring editing again to fill in remarks
- 🐛 Fixed issue where the Pomodoro timer's work sound sometimes did not play
- 🌐 i18n optimization

## v7.0.14 / 20260826

- 🐛 浏览器端无法使用webhook

## v7.0.13 / 20260823

- 🎨 移动端快捷按钮支持设置在左侧还是右侧
- 🎨 手机端快捷按钮支持显示习惯数，支持设置是否与任务数合并还是单独显示
- 🎨 mcp：新增任务提醒功能 [#348](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/348)
- 🎨 番茄钟：优化mini模式转正常模式的位置
- 🐛 普通任务拖动到重复实例，想作为子任务，会错误变为循环子任务，而不是这个实例任务的单次子任务
- 🐛 重复实例右键创建子任务，父任务会错误显示不存在

## v7.0.12 / 20260814

- 🎨 注册MCP适配思源v3.8.0
- 🐛 任务侧栏：拖动块到任务侧栏，会错误跟随拖动时的上方任务添加对应项目，而不是添加默认项目
- 🐛 关闭日历页签，日历任务信息悬浮窗依然显示
- 🐛 如果将无序列表加入到侧边栏，会出现block is not a task list item v3.8.0-alpha.3的提示，提示块类型并非任务块。

## v7.0.11 / 20260804

- 🐛 文档番茄钟会不断sql调用问题
- 🐛 新建任务的同时新建子任务，子任务没有继承父任务项目

## v7.0.10 / 20260802

- 🐛 任务侧栏：子任务完成后没自动移出今日任务列表

## v7.0.9 / 20260731

- 🎨 日历视图：习惯打卡完成后不立即隐藏习惯提醒时间
  - 未勾选“始终显示习惯提醒时间”：当天打卡完成后提醒时间保持显示，在第二天（即日期变为过去日期 dateStr < today 时）才会隐藏。
  - 勾选“始终显示习惯提醒时间”：无论当天还是过去的习惯打卡完成，均始终保留显示该提醒时间。
- 🎨 日历视图：任务双击打开编辑弹窗
- 🎨 日历视图：第一次打开时间轴视图，默认要滚动到当前时间
- 🎨 日历视图：进行中的番茄钟时长优化，使用预计时长
- 🎨 任务右键：快速调整日期，支持移至本周和移至下周指定星期
- 🐛 项目看板：快速调整日期后没有及时更新

## v7.0.8 / 20260730

- 🐛 任务侧栏：完成任务后没有自动刷新

## v7.0.7 / 20260729

- 🐛 任务侧栏：文档页签拖入侧栏，绑定的id错误为页签id而不为文档id [#340](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/340)

## v7.0.6 / 20260728

- 🎨 习惯打卡也添加打卡完成音效
- 🐛 番茄钟：补录删除番茄钟报错“invalid ID argument ”
- 🐛 日历视图：折叠非工作时段后，第一次打开日历时间段错位

## v7.0.5 / 20260724

- 🎨 添加任务完成音效
- 🎨 任务侧栏：显示设置新增添加「任务卡片是否显示文档标题」
- 🎨 任务侧栏：优化任务拖动
  - 支持拖动任务到一个任务的子任务上下方，快速变为一个任务的子任务
  - 项目看板的任务可以直接拖动到侧栏，作为某个任务的子任务
- 🎨 任务侧栏：改进任务拖动到侧栏快速创建任务的速度
- 🎨 任务侧栏：支持按任务结束日期排序
- 🎨 任务侧栏：新建任务，日期默认填充当天日期而不是逻辑天
- 🎨 优化每日提醒时间：如果一个任务只设置了开始时间，设置每日提醒时间默认只提醒当天。如果该任务取消勾选「开始日期过时后识别为过期任务」，则每日提醒时间会一直持续提醒到任务结束
- 🎨 日历视图：支持设置同时段最多显示几个任务
- 🎨 番茄钟：文档支持汇总子块的所有番茄钟数据
- 🎨 番茄钟：任务编辑弹窗的番茄钟数据汇总当前任务和子任务数据
- 🎨 番茄钟：块显示番茄钟数据包括其绑定任务的子任务番茄钟汇总
- 🎨 番茄钟：删除任务/取消绑定块，其绑定块的块属性番茄数据统计要删除对应任务的番茄数据，但保留自身块的番茄统计数据 [#338](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/338)
- 🎨 重复实例：支持添加指定日期的提醒时间
- 🎨 改进手机端快捷按钮交互：支持打开任务管理、项目管理、习惯打卡和日历视图
- 🐛 重复实例：修复重复实例编辑备注导致已完成实例丢失问题

## v7.0.3 / 20260718

- 🎨 统计看板：新增项目统计
- 🎨 项目看板：已完成子任务添加勾选动画
- 🎨 项目看板右键添加标签速度优化
- 🎨 项目看板：备注有图片的刷新加载优化。之前每次新增任务图片都会先不显示然后再显示，现在会缓存图片，保持显示。
- 🎨 任务侧栏：删除任务卡顿优化
- 🎨 任务编辑：跨天任务勾选跳过周末、跳过节假日，持续天数改为实际工作天数
- 🎨 日历视图：跨天任务在今日视图时支持右键选择今日忽略，今日忽略的跨天任务不再今日视图显示任务
- 🎨 日历视图：显示设置，新增「始终显示习惯提醒时间」，如果没勾选，过去日期的习惯提醒时间，会自动隐藏，如果勾选，则始终保持显示
- 🎨 块右键菜单：批量设置任务按钮仅在列表项有子块时出现
- 🎨 块右键菜单：列表项右键启动番茄钟时标题只包括父块不包括子块
- 🐛 项目管理：自定义项目状态丢失问题。自定义项目状态比如取消、订阅日历，并给项目设置，但是当插件禁用再启用，这些项目会错误变为进行中项目，丢失原有状态
- 🐛 项目看板右键打开quickreminderdialog编辑完成时间不会自动刷新
- 🐛 日历视图：习惯日历切换到月视图，会错误变为任务日历视图，不显示习惯
- 🐛 日历视图：任务侧栏的任务拖动到日历视图报错，无法快捷设置时间
- 🐛 日历视图：目前无法拖动修改跨天任务的每天提醒时间
- 🐛 习惯打卡：打卡记录和备注同步到标题块报错
- 🐛 重复任务：重复实例无法新建子任务错误为重复任务，应该为非重复的子任务，用于行动拆解。编辑重复原始任务创建的子任务才是创建重复子任务

## v7.0.2 / 20260712

- 🎨 MCP: task工具优化，新增get_task action，search_task输出简化节省token，search_task 搜索今日任务包括已完成任务
- 🎨 番茄钟：音量设置拖动优化，添加防抖定时器，避免拖动时抖动
- ♻️ 数据：重复实例数据优化,进行精简（程序自动迁移）

## v7.0.1 / 20260712

- 🎨 MCP：task工具支持绑定块、设置看板状态
- 🎨 MCP：project工具优化，保证项目属性不丢失
- ♻️ 数据：通过忽略无用字段，减少数据文件大小

## v7.0.0 / 20260711

- ✨ 新增任务管理 MCP

  - 具备四个工具：任务管理、项目管理、习惯管理、数据统计与专注
  - 调用方式：可使用思源v3.7.0+的智能体侧栏以及Siyuan Copilot插件v2.6.0+进行调用

  <img alt="PixPin_2026-07-11_23-39-27" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-07-11_23-39-27-20260711233928-lhtdp9e.png" />

  <img alt="PixPin_2026-07-11_23-40-26" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-07-11_23-40-26-20260711234030-n4w3zjf.png" />
- 🎨 批量新建任务：支持识别列表多层级
- 🎨 任务编辑：任务备注放入单独tab方便快速查看和编辑
- 🎨 任务编辑：图片支持调整大小，支持双击放大预览
- 🎨 任务编辑：快速调整日期移动至下周改为移动至七天后
- 🎨 任务编辑：任务状态新增「已完成」，方便在任务编辑时设置任务已完成
- 🎨 任务卡片样式：优化任务卡片的备注显示图片效果，以小图形式展示
- 🎨 番茄钟：点击日/周统计数据可便捷打开统计面板
- 🎨 番茄钟：工作结束/休息结束，弹窗未关闭，会持续循环播放结束声音
- 🎨 番茄钟：电脑端番茄钟置顶优化，网页视频全屏依然保持全屏
- 🎨 番茄钟：电脑端番茄钟支持快捷设置音量大小
- 🎨 番茄钟：如果有绑定块，点击任务标题，打开笔记，右击任务标题，打开任务编辑弹窗；如果没有绑定块，点击任务标题，打开任务编辑弹窗
- 🎨 项目看板：有绑定块的里程碑归档后也要显示删除线
- 💄 美化插件侧栏图标
- 🐛 番茄钟：开始番茄钟设置为不显示预设子菜单，目前块菜单依然会显示预设子菜单

## v6.9.20 / 20260705

- 🐛 已放弃的习惯打卡手机端还会不断提醒

## v6.9.19 / 20260704

- 🎨 日历视图：划选创建任务，时间范围显示在顶部
- 🎨 任务重复：支持每x月第y个星期几重复
  支持多选
- 🐛 日历视图：启用折叠时间段后，鼠标划选创建时间段任务，鼠标点击位置和创建的任务的时间不匹配，创建的任务时间段会更偏下

## v6.9.18 / 20260703

- 🎨 设置项支持分组
- 🐛 手机端思源v3.70 任务侧栏无法滚动
- 🐛 习惯打卡数字徽章需要忽略已放弃的习惯
- 🐛 番茄钟窗口继承优化

## v6.9.17 / 20260701

- 🎨 任务编辑：禁止创建没有日期但是有时间的任务
- 🎨 日历视图：性能优化
- 🎨 日历视图：支持设置日历视图到顶栏
- 🎨 任务编辑：自定义提醒时间开始和结束时间添加文字提醒
- 🐛 修复日期跨度过长导致思源程序卡死问题

## v6.9.16 / 20260629

- 🎨 任务显示优先级背景色优化：取消透明度设置，适配更多主题
- 🎨 跨天任务今日已完成优化：如果最后一天或者过期后标记为今日已完成，说明已经完成了，需要标记为已完成，避免第二天又出现
- ♻️ 性能优化：全局只使用一个lute实例，渲染Markdown

## v6.9.15 / 20260628

- 🎨 日历视图侧栏优化：隐藏年、月、多日、日视图按钮，默认就是日视图
- 🎨 日历视图：如果跨天任务设置了今日提醒，但是已经今日已完成，则不再显示今日提醒时间
- 🎨 日历视图：右键新增「添加提醒时间」、「快速调整时间」
- 🎨 日历视图支持折叠时间段
- 🎨 项目看板：跨父子任务拖动排序优化
- 🎨 块右键创建任务的项目继承改进：父文档是项目绑定块，当前文档没有绑定任务时，当前文档的块创建任务自动继承父文档所属项目
- 🐛 通知提醒跳过已放弃的任务

## v6.9.14 / 20260611

- 🎨 ics导出：适配重复任务和跨天任务设置了跳过周末和节假日
- 🎨 日历视图：支持显示跨天任务跳过周末、节假日效果
- 🎨 块绑定任务弹窗：显示重复实例优化
- 🐛 任务编辑：设置农历每年重复的日期与任务起始日期不一致时的冲突问题

## v6.9.13 / 20260610

- 🎨 任务侧栏：支持右键设置状态
- 🎨 任务提醒时间显示优化
- 🎨 优化已放弃任务的复选框显示
- 🐛 项目看板：父任务完成，子任务没有自动完成

## v6.9.12 / 20260606

- 🎨 插件设置：「任务设置」新增设置项，跨天任务和今日可做任务，可设置点击复选框是今日已完成还是整体完成，默认为全部完成
- 🎨 任务侧栏和项目看板：优化拖动任务的时边缘自动滚动效果
- 🎨 项目侧栏文件夹视图和项目看板：新增打开项目统计弹窗

## v6.9.11 / 20260605

- 🐛 任务侧栏：跨天任务勾选今日已完成后，要在「所有未完成」筛选中里显示，不在「已完成」显示
- 🐛 任务侧栏：跨天任务今日已完成编辑，错误显示完成时间为今日已完成时间
- 🐛 任务侧栏和块绑定任务：已完成和今日已完成显示混乱
- 🐛 项目看板子任务完成，不在完成状态列显示
- 🐛 ics导出：如果任务设置了开始日期+开始时间+结束日期，但是没有设置结束时间，生成的ics事件结束日期不对

## v6.9.10 / 20260603

- 🐛 日历视图：周视图切换，标题累加
- 🎨 任务侧栏：跨天任务点击复选框，默认行为改为今日已完成，全部完成这个任务需要右键勾选标记为已完成

## v6.9.9 / 20260603

- ✨ 支持CalDav订阅（钉钉日历、飞书、企业微信、QQ邮箱），订阅的日历自动创建单独一个项目，不再与其他项目任务混合
- 🎨 日历视图改为免费功能
- 🎨 日历视图周视图添加周数显示
- 🎨 订阅任务支持打开查看任务弹窗
- 🎨 任务编辑：同时填充开始日期和结束日期，修改开始日期后，根据持续天数自动修改结束日期
- 🎨 任务编辑：除跨天任务外，非重复任务（包括无日期任务）都可以设置每天提醒时间
- 🎨 番茄钟：开始番茄钟支持设置显示/隐藏预设子菜单，默认不显示

## v6.9.8 / 20260602

- 🎨 webhook 内置飞书和企业微信默认请求体
- 🎨 任务编辑：重复任务的显示优化

## v6.9.7 / 20260602

- 🎨 webhook通知优化：添加标题参数
- 🎨 任务创建：前如果同时设置了开始日期和结束日期，只设置了开始时间，没设置结束时间，也能保存

## v6.9.6 / 20260601

- 🎨 习惯打卡的打卡emoji和备注支持同步到块
- 🎨 支持webhook提醒

## v6.9.5 / 20260528

- 🎨 项目看板：设置优先级显示优化，跟随优先级样式风格
- 🎨 任务侧栏：显示跨天任务的自定义提醒设置为每天，需要每天显示具体时间
- 🎨 任务侧栏：一个任务设置跨天任务，又设置每日可做任务，当日期到了跨天任务设置的日期范围内，要移除每日可做，变为普通任务进行推进
- 🎨 手动中断番茄钟，需要把临时番茄钟删除，只有意外中断番茄钟才保留临时番茄钟

## v6.9.4 / 20260526

- 🎨 跨天任务自定义提醒时间支持设置每天提醒
- 🎨 任务侧栏：搜索后的分页显示刷新
- 🎨 项目看板：支持调整分组宽度，并支持记忆，双击调整框支持恢复为默认
- 🎨 项目看板：状态看板支持以页签方式显示
- 🐛 项目看板：父子任务都设置为放弃，在放弃状态栏看不到放弃的子任务
- 🐛 项目看板：父任务修改状态，已完成的子任务错误被取消完成状态
- 🐛 项目看板：状态看板如果有分组，新建任务没有显示分组，需要刷新才显示
- 🐛 项目看板：子任务拖动到其他状态栏，会错误解除父子任务关系
- 🐛 项目看板：独立的子任务（即状态与父任务不一样）DOM顶部需要显示父任务名称
- 🐛 任务绑定：任务绑定的是文档id，点击“更新绑定块内容为当前标题”，错误把文档的内容被错误替换为任务的事件标题值

## v6.9.3 / 20260524

-🎨 项目看板：分组独立为项目保留标签

## v6.9.2 / 20260523

- 🎨 文件夹聚合看板支持汇总项目标签

## v6.9.1 / 20260523

- 🎨 项目看板：分组独立为项目，保留文件夹设置
- 🎨 项目侧栏：目前如果没有一个项目，创建的文件夹不显示，应该也要显示
- 🎨 项目侧栏：项目文件夹管理弹窗样式优化
- 🎨 项目编辑弹窗：自动聚焦到标题输入框
- 🎨 日历视图：支持调整上色不透明度

## v6.9.0 / 20260523

- 🎨 任务优先级样式优化：支持设置优先级是用背景色还是复选框边框表示

  <img alt="PixPin_2026-05-22_12-37-29" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-05-22_12-37-29-20260522123734-k4oi8cv.png" style="width: 547px;" />
- 🎨 任务侧栏：如果父任务不是当天任务，子任务设置为当天任务，只显示子任务

  <img alt="PixPin_2026-05-21_16-38-57" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-05-21_16-38-57-20260521163858-opzeb63.png" />
- 🎨 任务侧栏：更多菜单添加进入多选和退出多选选项
- 🎨 任务编辑弹窗：改造为多Tab样式，包含当前任务Tab、子任务Tab，方便查看子任务

  <img alt="PixPin_2026-05-22_16-26-45" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-05-22_16-26-45-20260522162645-lx0ahmh.png" style="width: 346px;" />
- 🎨 粘贴新建子任务：支持保存内容为模板，快捷调用模板来创建子任务

  <img alt="PixPin_2026-05-22_23-13-58" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-05-22_23-13-58-20260522231402-3oonwi8.png" style="width: 201px;" />
- 🎨 项目侧栏：美化样式。项目名前添加圆点，圆点颜色为项目颜色
- 🎨 项目侧栏：支持文件夹视图。支持多级文件夹管理项目，文件夹支持打开项目看板同时查看多个项目

  <img alt="PixPin_2026-05-21_23-22-13" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-05-21_23-22-13-20260521232216-jkkn7xo.png" style="width: 286px;" />

  <img alt="PixPin_2026-05-21_21-25-38" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-05-21_21-25-38-20260521212556-b4x9bqg.png" />
- 🎨 任务编辑、日历视图等选择项目时支持按状态/文件夹显示

  <img alt="PixPin_2026-05-22_12-03-55" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-05-22_12-03-55-20260522120358-a3mja6k.png" />
- 🎨 插件自带默认项目“收集箱”，无项目的任务自动归属于收集箱

  <img alt="PixPin_2026-05-22_16-46-42" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-05-22_16-46-42-20260522164657-oh2rdko.png" />
- 🎨 项目看板：标签选择菜单美化

  <img alt="PixPin_2026-05-21_16-13-35" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-05-21_16-13-35-20260521161339-dtm9i5g.png" />
- 🎨 项目看板：分组看板只筛选一个里程碑时，新建任务，默认添加该里程碑
- 🎨 插件设置：如果没有设置新建文档的笔记本，默认选择第一个笔记本
- ♻️ 任务渲染统一：任务侧栏、四象限面板、项目看板、块绑定任务弹窗、文档任务管理弹窗
- 🐛 番茄钟静音再开启会把之前没播放的声音播放
- 🐛 块显示番茄钟数据统计错误

## v6.8.11 / 20260521

- 🎨 任务提醒跳过周末：支持跳过周六周日、周六、周日、不跳过四种状态
- 🎨 插件设置支持恢复默认值
- 🎨 数据迁移：修改筛选器设置的数据存储文件名

## v6.8.10 / 20260521

- 🎨 番茄钟支持备注 [#299](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/299)

  <img alt="1779295135006" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/1779295135006-20260521003859-n1kcfou.png" style="width: 410px;" />

  <img alt="image" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/image-20260521003908-598yf01.png" style="width: 409px;" />
- 🎨 日历视图支持显示番茄钟备注、支持编辑番茄钟数据

  <img alt="PixPin_2026-05-21_00-41-25" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-05-21_00-41-25-20260521004129-sn4nfqf.png" />
- 🎨 番茄钟：正计时暂停优化
- 🎨 番茄钟优化保存：记录番茄钟开始时间，如果意外终止方便补录 [#301](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/301)

## v6.8.8 / 20260520

- 🎨 任务提醒支持跳过周末和节假日
- 🎨 全局设置新增:「无关键词的单日期默认识别为开始日期还是结束日期」
- 🎨 全局设置新增：「只有开始日期的未完成任务，过时后默认视为过期」选项
- 🎨 日历视图支持显示/隐藏任务提醒时间
- 🐛 日历视图调整定时任务时长错误丢失结束日期

## v6.8.7 / 20260518

- 🎨 日期显示优化：区分只有开始日期和只有结束日期的情况
  - 只有截止日期：未来显示 还剩x天，过期显示 已过期x天。
  - 只有开始日期：未来显示 x天后开始，开始后显示 已开始x天。
  - 重复任务/重复实例只有开始日期：过期后按同日截止处理，显示 已过期x天。
- 🎨 任务编辑弹窗：如果只有开始时间或者只有结束时间，在持续x天添加一个交换按钮，点击之后可以交换开始时间和结束时间
- 🎨 日历视图显示优化：靠任务左右边框区分只有开始日期与同时有开始日期和结束日期的任务
- 🎨 日历视图显示优化：侧栏不隐藏checkbox
- 🎨 日期智能识别：单日期默认识别为截止日期
- 🎨 任务侧栏和日历视图创建单日期任务，默认同时填充开始时间和结束日期
- 🎨 任务列表状态与任务进行中/放弃状态联动默认为false
- 🎨 mini番茄钟显示任务名称
- 🎨 优化手机端任务侧栏悬浮窗口高度
- 🎨 项目看板：支持隐藏任务分类
- 🎨 插件设置：支持项目看板全局显示设置

## v6.8.6 / 20260429

- 🎨 手机端新增查看任务弹窗的快捷悬浮按钮
- 🎨 任务笔记设置：任务列表状态联动支持关闭
- 🎨 任务侧栏：筛选器筛选无项目放弃任务，筛选不出来
- 🎨 任务侧栏的计数优化：不计数已放弃、今日已忽略任务

## v6.8.5 / 20260429

- 🎨 日历视图：显示习惯打卡数据优化。如果今天这个习惯已经完成打卡了，今天就再显示提醒时间了，只显示打卡数据
- 🎨 日历页签和日历侧栏同时显示，在其中一个拖拽、删除任务后，另一个也需要更新
- 🐛 日历视图：拖拽任务调整时间后，鼠标悬浮的提示内容没有及时更新

## v6.8.4 / 20260428

- 🎨 日历视图显示习惯提醒优化：今日的过期提醒依然显示，方便补打卡
- 🎨 日历视图显示习惯打卡数据优化
- 🐛 修复日历视图显示任务完成时间，已完成任务不能再拖拽

## v6.8.3 / 20260427

- 🎨 日历视图显示任务完成时间优化:支持非全天任务、全天任务、无日期任务的完成时间支持单独开关
- 🎨 日历视图显示任务完成时间优化：可以拖动直接修改任务完成时间
- 🎨 日历视图显示习惯打卡数据，支持直接拖动调整数据
- 🎨 日历视图显示任务完成时间支持按任务上色方式显示
- 🎨 日历视图显示番茄钟专注时间支持按任务上色方式显示

## v6.8.2 / 20260427

- 🎨 切换主题自动刷新，适配任务优先级样式
- 🎨 筛选器管理弹窗：支持移动端拖拽排序
- 🎨 过滤器支持恢复默认过滤器
- 🎨 日历视图显示习惯优化：未来时间显示习惯提醒，而习惯打卡数据始终显示，打卡数据标题前添加打卡emoji

## v6.8.1 / 20260426

- 🎨 任务状态看板，如果没有分组的时候，出现垂直滚动条之后，任务的边框被盖住了不完整显示

## v6.8.0 / 20260426

- 🎨 任务管理侧栏：支持显示任务状态
- 🎨 任务管理侧栏：支持限制标题一行显示
- 🎨 日历视图显示习惯优化，未来日期显示习惯提醒，而过去日期显示实际的习惯打卡时间
- 🎨 统计弹窗的Tab顺序调整：把任务摘要放在任务统计右边
- 🎨 重复实例支持绑定块
- 🐛 任务摘要显示重复实例优化

## v6.7.9 / 20260422

- 🎨 项目标签优化：支持同步标签到其他项目，支持批量新建标签
- 🎨 块拖动到任务侧栏和日历视图新建任务，像块右键新建任务一样，自动继承项目、分组、分类
- 🎨 任务完成后，如果绑定块是任务列表块（type为l），并且只有一个列表项块，则把这个列表项块打勾
- 🎨 拖动块到日历视图、任务侧栏新建任务，默认需要给任务添加「进行中」看板状态
- 🎨 项目编辑弹窗：支持给项目颜色设置随机颜色
- 🎨 任务编辑弹窗：无分类优化
- 🎨 ics 上传，检测 endpoint 是否为局域网/私有 IP 地址。
- 🎨 番茄钟：mini窗口样式默认改为横向进度条样式
- 🎨 插件设置弹窗：适配手机端
- 🐛 番茄钟：全局番茄钟正常模式点击顶部设置按钮无法弹出切换菜单

## v6.7.8 / 20260420

- 📝 插件README更新
- 🎨 番茄钟设置界面补充使用说明文档
- 🎨 更新日志弹窗：一次最多只展示10个更新版本的更新日志

## v6.7.7 / 20260419

- 🎨 查看番茄钟弹窗：样式优化
- 🎨 全局番茄钟：默认模式的自适应窗口大小样式优化
- 🎨 项目编辑弹窗：项目标题名称文案优化
- 🎨 项目侧栏优化：项目开始日期显示年份，隐藏项目状态标签
- 🎨 番茄钟吸附设置默认改为屏幕右侧吸附
- 🐛 日历视图：拖动多天任务，会因为鼠标拖动的不是第一天导致设置的日期不对
- 🐛 非列表块拖动到任务侧栏、日历视图来创建任务报错：block is not a list item

## v6.7.6 / 20260418

- 🎨 手机端番茄钟全屏优化
- 🎨 查看番茄钟弹窗优化：适配手机端，新增开始番茄钟、开始正计时按钮

## v6.7.5 / 20260418

- 🎨 全局番茄钟：mini模式横向进度条支持点击emoji切换模式
- 🎨 番茄钟：临时修改番茄时长后会一直应用到窗口关闭
- 🎨 全局番茄钟：思源放在后台时的切换模式优化
- 🐛 在MAC电脑上，目前如果思源主体全屏了，全局番茄钟也会错误全屏

## v6.7.4 / 20260417

- 🎨 块绑定任务，已完成的任务不要显示逾期x天，显示完成于xx
- 🎨 任务新建/编辑弹窗：优化选项展示顺序，把任务分类、优先级、项目设置提前
- 🎨 项目看板显示设置：新增隐藏无进行中任务的分组、隐藏无今日任务的分组
- 🐛 项目看板：拖动任务排序会错误重置排序方式的问题

## v6.7.3 / 20260417

- 🎨 如果块是任务列表，右键菜单添加任务状态设置，子菜单支持设置进行中、放弃、已完成
- 🎨 点击「更新绑定块内容为当前标题」按钮时添加confirm弹窗，避免误触
- 🎨 日历视图父任务悬浮支持显示子任务内容

## v6.7.2 / 20260415

- 🎨 优化绑定块的自定义块标点击打开弹窗的性能

## v6.7.1 / 20260414

- 🎨 日历视图：提醒时间如果没有结束时间，默认为15分钟
- 🎨 日历视图：任务的提醒时间，不显示checkbox
- 🎨 日历视图：任务已经过期的提醒时间，自动变淡，变成完成样式
- 🎨 日历视图：支持显示习惯的提醒时间
- 🎨 日历视图：点击没有绑定块的任务不需要提示
- 🎨 文档块右键菜单新增开始番茄钟按钮
- 🎨 优化绑定块的块标日期显示
- 🎨 里程碑绑定块支持显示里程碑日期
- 🎨 苹果移动端适配：任务右上角添加右键菜单按钮 [#312](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/312)
- 🎨 番茄钟：新增桌面端是否启用全局番茄钟设置
- 🎨 番茄钟：内置番茄钟点击切换模式按钮，菜单显示不全优化
- 🎨 番茄钟：全局番茄钟的字体跟随思源设置
- 🎨 习惯打卡：如果习惯今天已打卡完成，设置的今天后面的提醒不应该再提醒
- 💄 任务绑定了块其标题颜色遵循思源块引颜色设置
- 💄 四象限面板标题重要不紧急和不重要但紧急的背景色反了
- 💄 四象限面板：无优先级任务不设置背景色
- 💄 任务侧栏：无优先级任务不设置背景色

## v6.7.0 / 20260413

- ✨ 任务提醒时间支持设置结束时间，日历视图支持显示任务的多个提醒时间
- 🎨 项目看板：勾选隐藏无任务的状态栏，任务状态看板也需要隐藏状态列
- 🎨 日历视图：右键菜单添加查看番茄钟按钮
- 🎨 筛选器：自定义筛选器的日期如果为今日任务或今日任务+过期任务，要和内置的今日任务一样，出现每日可做和订阅任务分组
- 🐛 重复实例右键菜单查看番茄钟没有正确显示番茄数据
- 🐛 筛选器：内置的今日任务、明日任务、未来七天、未来任务、无日期任务状态应该是筛选未完成，错误显示为全部任务
- 🐛 全局番茄钟优化

## v6.6.10 / 20260413

- 🐛 全局番茄钟优化

## v6.6.9 / 20260412

- ✨ 任务支持置顶
- 🎨 日历视图：显示设置支持隐藏checkbox
- 🎨 日历视图：适配手机端。手机端不显示任务checkbox，以显示更多文字
- 🎨 任务侧栏：过滤器新增过期任务筛选
- 🎨 任务侧栏：任务完成样式优化：添加300ms延迟再更新列表
- 🎨 任务侧栏：右键菜单新增标记为已完成/未完成
- 🎨 设置面板：支持搜索设置项
- 🎨 任务绑定块：支持显示任务日期
- 🎨 块右键设置为任务继承改进：当项目/分组绑定的是“块”时，同文档下的块新建任务也应继承对应分项目/分组
- 🎨 项目状态支设置所属的项目是否参与侧栏项目记数
- 🎨 为iOS移动端适配右键菜单 [#312](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/312)
- 🎨 习惯打卡：习惯支持绑定网页链接
- 🎨 习惯打卡：今日待打卡支持设置是否显示已打卡习惯
- 🐛 任务绑定任务列表块，完成之后自动勾选任务列表
- 🐛 全局番茄钟优化：思源放在后台有时无法自动切换模式

## v6.6.8 / 20260407

- 🎨 项目看板：显示设置支持隐藏没有任务的状态
- 🎨 为iOS移动端适配右键菜单 [#312](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/312)
- 🎨 重复任务实例完成后不应该再弹窗提醒
- 🎨 四象限：启用项目状态筛选会持久化记忆
- 🐛 四象限：启用项目状态筛选时，项目修改状态，并不会更新筛选的项目

## v6.6.7 / 20260407

- 🎨 项目看板：显示设置支持用页签显示自定义分组
- 🎨 项目看板：任务列表视图新增已放弃
- 🎨 项目看板：显示设置支持用页签显示自定义分组
- 🎨 任务侧栏：改进过滤器筛选具体看板状态
- 🎨 导入ics：支持导入没有UID的ics文件
- 🎨 导入ics：改进任务导入时的项目状态设置，默认不为进行中
- 🐛 任务侧栏：今日任务无法右键修改项目状态

## v6.6.6 / 20260402

- 🎨 习惯打卡：新增打卡日志展示
- 🎨 习惯打卡：补打卡的弹窗优化，如果习惯设置了已打卡的选项不显示在菜单中，也要隐藏已打卡项和同分组打卡项
- 🎨 任务编辑弹窗：编辑提醒时间后自动排序
- 🎨 项目看板：优化项目看板保存
- 🎨 项目看板：右键菜单新增在任务前和任务后新增任务
- 🐛 手机端关闭侧栏，没有成功关闭

## v6.6.5 / 20260402

- 🎨 块右上角显示的番茄钟数据合并块番茄数据和绑定的任务番茄数据

## v6.6.4 / 20260401

- 🎨 日历视图：重复任务放弃，过去已完成的实例依然要显示
- 🐛 项目看板：重复实例批量设置状态优化
- 🐛 任意块支进行番茄钟：继承番茄钟时没有写入块属性

## v6.6.3 / 20260331

- ✨ 支持定义全局项目状态
- ✨ 项目看板内置放弃状态
- 🎨 项目看板：看板分组支持隐藏特定状态
- 🎨 块通过右键菜单进行番茄钟优化

## v6.6.2 / 20260331

- ✨ 任意块无需设置为任务即可进行番茄钟，点击番茄钟信息即可查看/编辑块番茄钟数据

  <img alt="PixPin_2026-03-31_09-03-25" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-03-31_09-03-25-20260331090341-bc3lh76.png" />
- 🎨 任务完成，自定义进度条自动变为100%

## v6.6.1 / 20260331

- ✨ 任务编辑：支持自定义任务进度条
- 🎨 任务侧栏：重复任务编辑所有实例的抖动优化
- 🎨 习惯打卡：重复任务支持绑定习惯完成打卡和记录番茄钟
- 🎨 日历上传：手机端/浏览器端支持S3上传ICS
- 🎨 银河麒麟系统番茄钟emoji丢失

---

- ✨ Task Editing: Supports custom task progress bars
- 🎨 Task Sidebar: Jitter optimization for editing all instances of recurring tasks
- 🎨 Habit Check-ins: Recurring tasks support binding habits for completing check-ins and recording Pomodoros
- 🎨 Calendar Upload: Mobile/Browser support for S3 uploading of ICS files
- 🎨 Galaxy Kylin system Pomodoro emoji missing

## v6.6.0 / 20260328

- 🎨 任务支持绑定习惯，自动完成打卡和番茄钟记录

  <img alt="PixPin_2026-03-28_20-38-41" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-03-28_20-38-41-20260328203853-hxpcn81.png" />

  <img alt="PixPin_2026-03-28_19-03-47" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-03-28_19-03-47-20260328190402-4sb5432.png" />
- 🎨 文档页签支持直接拖入任务侧栏和日历侧栏来快速新建任务
- 🎨 项目看板：支持多选排序

  <img alt="PixPin_2026-03-28_20-39-57" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-03-28_20-39-57-20260328204013-gcl2j4q.png" />
- 🎨 项目侧栏：支持多选排序
- 🎨 任务侧栏：支持按项目排序
- 🎨 任务侧栏：过滤器支持指定排序方式
- 🎨 任务侧栏：右键修改重复任务实例的分类默认修改的是全部重复任务，只有调整日期、修改优先级才是只修改实例
- 🎨 任务侧栏：今日已完成根据逻辑天计算日期，一天开始时间设置为03:00, 02:00完成的任务也算作今天完成
- 🎨 任务侧栏：增强完成任务、批量编辑任务性能
- 🎨 任务侧栏: 跨天任务支持今日忽略
- 🎨 项目看板：增强完成任务性能
- 🎨 统计视图：习惯统计Tab支持编辑习惯
- 🐛 文档设置为任务，添加的图标刷新后会消失
- 🐛 日期智能识别：“后天”无法识别
- 🐛 任务侧栏: 每年指定日期范围错误筛选出未来年份，应该只筛选今年日期
- 🐛 习惯打卡：编辑习惯之后习惯排序会错误重置

---

- 🎨 Tasks support habit binding, automatically completing check-ins and Pomodoro timer records
- 🎨 Document tabs can be directly dragged into the task sidebar or calendar sidebar to quickly create new tasks
- 🎨 Project board: Supports multi-select sorting
- 🎨 Project sidebar: Supports multi-select sorting
- 🎨 Task sidebar: Supports sorting by project
- 🎨 Task sidebar: Filters support specifying sorting methods
- 🎨 Task sidebar: Right-clicking to modify the category of a recurring task instance defaults to modifying all recurring tasks; only adjusting dates or changing priority will modify the single instance
- 🎨 Task sidebar: "Completed today" is calculated based on the logical day, with the start time set at 03:00. Tasks completed by 02:00 are also counted as completed today
- 🎨 Task sidebar: Enhanced performance for completing tasks and batch editing tasks
- 🎨 Task sidebar: Cross-day tasks support "ignore today"
- 🎨 Project board: Enhanced performance for completing tasks
- 🎨 Statistics view: Habit tracking tab supports editing habits
- 🐛 When a document is set as a task, the added icon disappears after refresh
- 🐛 Smart date recognition: "Day after tomorrow" cannot be recognized
- 🐛 Task sidebar: Yearly specified date range incorrectly filters future years; should only filter this year's dates
- 🐛 Habit tracking: After editing a habit, the habit order is incorrectly reset

## v6.5.8 / 20260327

- 🐛 批量新建任务失败

## v6.5.7 / 20260326

- 🎨 项目看板：任务右键支持查看番茄钟
- 🎨 项目看板：增强完成任务的性能
- 🎨 任务侧栏：任务的分类样式和任务勾选框优化

  <img alt="PixPin_2026-03-26_21-50-55" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-03-26_21-50-55-20260326215057-droerne.png" />
- 🎨 日历视图：打开日历摘要默认为今天
- 🎨 任务查看番茄钟弹窗：默认隐藏休息时间
- 🐛 日历视图：如果有任务设置了开始日期和时间，并设置了结束日期但没有结束时间，日历视图会打不开

---

- 🎨 Project Kanban: Right-click on tasks to view Pomodoro timer
- 🎨 Project Kanban: Enhanced performance for completing tasks
- 🎨 Task Sidebar: Optimized styling for task categories

  <img alt="PixPin_2026-03-26_21-50-55" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-03-26_21-50-55-20260326215057-droerne.png" />
- 🎨 Calendar View: Open calendar summary defaults to today
- 🎨 Task Pomodoro Timer Pop-up: Rest time hidden by default
- 🐛 Calendar View: If a task has a start date and time set, and an end date but no end time, the calendar view fails to open

## v6.5.6 / 20260326

- ✨ 新增版本更新提醒
- 🎨 习惯打卡：以番茄钟为目标的习惯，打卡按钮为番茄钟时，如果习惯目标时长小于默认番茄时长，则使用目标时长为番茄钟
- 🎨 习惯打卡：统计视图悬浮打卡格子，统一显示日期和星期

  <img alt="PixPin_2026-03-26_11-48-33" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-03-26_11-48-33-20260326114834-eh7anzn.png" />

## v6.5.5 / 20260325

- 🎨 习惯打卡：统计样式美化，统计日期格子对不同数量的emoji显示优化

  <img alt="PixPin_2026-03-26_11-48-40" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/PixPin_2026-03-26_11-48-40-20260326114840-2nh3dni.png" />
- 🎨 习惯打卡：习惯打卡以番茄钟为目标，默认使用全局番茄钟时长
- 🎨 习惯打卡：习惯如果以番茄钟为目标，编辑习惯选项可以选择打卡按钮是番茄钟or正计时，将会把侧栏按钮改成番茄钟or正计时
- 🎨 日历视图：特定时间任务排序优化，不按优先级按时间排序，除非时间一样
- 🎨 任务编辑：选择分类默认单选，要打开多选checkbox才可以多选
- 🎨 任务侧栏筛选器：日期筛选默认是单选，要打开多选checkbox才可以多选
- 🎨 使用思源内置悬浮提示样式来提示
- 🐛 任务侧栏筛选器：修改内置过滤器，会出现重复过滤器
- 🐛 跨天任务设置为每日可做，会同时出现两个今日已完成改进

  1. 任务没到任务期，不显示任务的今日已完成，而显示每日可做的今日已完成和今日已忽略
  2. 任务到了任务期，就不是每日可做，不显示每日可做的今日已完成和今日已忽略
- 🐛 日历视图：已结束已放弃的习惯还会在日历视图显示
- 🐛 日历视图：显示习惯的开关没有记忆

## v6.5.4 / 20260322

- 🎨 番茄钟：非自动番茄钟模式，使用吸附模式，完成工作和休息时间后要自动恢复为正常模式
- 🎨 习惯打卡：新增已结束和已放弃习惯筛选项，已结束和已放弃习惯不显示在统计视图，在习惯概览可以单独显示
- 🎨 习惯打卡：美化补打卡弹窗样式
- 🎨 习惯打卡：侧栏优化样式
- 🎨 习惯打卡：新增习惯，默认习惯颜色改为绿色，而不是随机颜色，用户想要随机颜色可以点击按钮生成随机色
- 🎨 统计视图：调大窗口宽度
- 🎨 日历视图：支持隐藏番茄休息时间

## v6.5.3 / 20260322

- 🎨 优化日历视图样式
- 🎨 日历视图显示习惯打卡顺序与侧栏逻辑一致
- 🎨 先初始化 UI，避免加载数据记录异常/耗时影响 Dock 注册
- 🐛 习惯侧栏：计数适配番茄钟为目标
- 🐛 任务编辑：普通任务提醒时间再编辑丢失
- 🐛 习惯打卡：添加打卡，目前会错误默认高亮所有和第一个emoji相同的打卡项

## v6.5.2 / 20260322

- ♻️ 性能优化：番茄钟数据按天来保存文件
- 🎨 习惯打卡：统计时，没完成打卡不显示橙色，只有达标才显示颜色
- 🎨 习惯打卡：优化习惯打卡单习惯弹窗的统计样式

## v6.5.1 / 20260322

- 🐛 迁移打卡数据导致数据丢失问题
- 🐛 侧栏任务数量统计不考虑不在侧栏显示的订阅日历数据

## v6.5.0 / 20260321

- ✨ 习惯支持右键进行番茄钟，习惯支持设置番茄钟为完成目标
- ✨ 日历视图支持显示习惯
- ✨ 统计视图：新增习惯统计和任务摘要
- 🎨 电脑伺服到移动端也禁止任务拖动
- 🎨 跨天后同步刷新习惯侧栏
- 🎨 重复任务支持相对日期提醒
- 🎨 习惯支持艾宾浩斯重复
- 🎨 艾宾浩斯重复优化：重复周期按照1，2，4，7，15，15，15，15，15，15，15，15..循环
- 🎨 优化新建子任务的分类自动填充，优先使用父任务的分类而不是项目分类
- 🎨 任务管理：记忆选择的筛选器

## v6.4.0 / 20260319

- 🎨 习惯支持移动端系统通知
- 🎨 番茄钟mini模式继承优化
- 🎨 番茄钟：电脑端全局番茄钟，每个工作空间拥有独立番茄钟
- 🎨 跨天任务自动调整日期优化，可以分别调整开始和结束日期
- 🎨 任务管理侧栏: 添加提醒时间备注显示
- 🎨 重复任务：支持每隔x月重复，设置31号每月重复，会自动映射到每月最后一天
- 🎨 重复任务：重复实例拖动修改排序和优先级，直接改原始任务的sort和优先级，避免这个实例拖动修改了，下个实例还是原来的排序
- ♻️ 习惯打卡数据重构：打卡数据每个习惯单独一个文件，适配打卡数据多的情况
- 🐛 按时间排序+优先级降序，始终是优先级升序的效果
- 🐛 四象限完成任务没刷新
- 🔥 移除外置emoji选择组件，使用思源内置emoji选择弹窗

## v6.3.0 / 20260315

- ✨ 移动端设备系统通知优化：提前生成系统通知，
- 🎨 任务编辑：提醒时间适配移动端，粘贴块引用改为复制块引用
- 🎨 粘贴新建任务：支持预览日期识别结果
- 🎨 批量设置块为任务：批量设置项目的应用按钮支持多次点击
- 🎨 番茄钟：mini 模式拖动到哪里，恢复正常模式时窗口中心就在哪里
- 🎨 番茄钟：完善随机微休息弹窗关闭和番茄钟结束可能的重复完成问题
- 🐛 绑定块任务弹窗显示截止日期修复
- 🐛 日历视图：查看更多任务，fc-popover  右键编辑任务会错误高亮整个fc-popover，导致点
  击fc-popover，是点击任务的效果，无法关闭fc-popover

## v6.2.9 / 20260310

- 🎨 多选块批量创建任务：支持设置分组和里程碑
- 🎨 多选块批量创建任务：优化性能，不再调用exportMdContent获取标题和备注
- 🎨 任务侧栏：拖动排序父任务，子任务也要跟着移动
- 🎨 番茄钟：mini模式优化
- 🎨 安装插件不自动创建配置文件，避免因为同步会导致数据丢失
- 🐛 日历视图编辑有time的固定时间任务，没设置endDate和endTime，编辑的时候会错误添加endDate
- 📝 vip：明确月会员为30天
- 🎨 系统通知：适配思源v3.5.10

---

- 🎨 Multi-select block batch task creation: Supports setting groups and milestones
- 🎨 Multi-select block batch task creation: Optimized performance, no longer calls exportMdContent to retrieve titles and notes
- 🎨 Task sidebar: Dragging to sort parent tasks also moves child tasks accordingly
- 🎨 Pomodoro Timer: Mini mode optimization
- 🎨 Installing plugins no longer automatically creates configuration files to prevent data loss due to synchronization
- 🐛 Calendar view editing fixed-time tasks with 'time' set but no 'endDate' and 'endTime' incorrectly adds 'endDate' during editing
- 📝 VIP: Clarifies that monthly membership is for 30 days
- 🎨 System notifications: Adapted for SiYuan v3.5.10

## v6.2.7 / 20260309

- 🎨 番茄钟：全局番茄钟mini模式支持调整大小
- 🎨 任务侧栏：排序优化
  1. 非优先级排序模式，拖拽任务不调整优先级，只改变sort值
  2. 非优先级排序模式，相同值情况下按照sort值排序
- 🎨 适配思源v3.5.10系统通知
- 🐛 任务侧栏：自定义筛选器设置分类筛选时的数据加载刷新问题

---

- 🎨 Pomodoro Timer: Global Pomodoro Timer mini mode now supports resizing
- 🎨 Task Sidebar: Sorting optimization
  1. In non-priority sorting mode, dragging tasks does not adjust priority, only changes the sort value
  2. In non-priority sorting mode, items with the same value are sorted according to their sort value
- 🎨 Adapted to SiYuan v3.5.10 system notifications
- 🐛 Task Sidebar: Fixed data loading and refresh issues when setting category filters in custom filters

## v6.2.6 / 20260308

- 🎨 番茄钟支持预设
- 🎨 番茄钟：优化点击开始时进度条跳跃问题
- 🎨 番茄钟：优化电脑端全局番茄钟声音播放问题
- 🎨 番茄钟：声音删除取消声音选中和停止试听播放
- 🎨 任务侧栏：支持多选排序
- 🎨 任务编辑：开头四个空格不解析为代码块
- 🎨 任务编辑：优化番茄钟预计时长交互
- 🎨 任务管理：删除任务显示删除的任务名称
- 🎨 过滤器筛选优化一个任务多个分类的情况
- 🎨 webdav 浏览器上传适配
- 🎨 日期识别优化：使用逗号和句号来分割时间识别上下文
- 🎨 跨平台复制文本优化
- 🐛 项目看板：编辑有绑定块的任务，编辑内容之后，任务会及时更新，然后又会恢复为原来样式，然后又恢复成新的内容，而没有绑定块的内容就不会这样

---

- 🎨 Pomodoro timer supports presets
- 🎨 Pomodoro timer: Optimized the issue of progress bar jumping when starting
- 🎨 Pomodoro timer: Optimized global Pomodoro timer sound playback on desktop
- 🎨 Pomodoro timer: Sound deletion cancels sound selection and stops preview playback
- 🎨 Task sidebar: Supports multi-select sorting
- 🎨 Task editing: Leading four spaces are not parsed as code blocks
- 🎨 Task editing: Optimized Pomodoro estimated duration interaction
- 🎨 Task management: Deleted tasks display the deleted task name
- 🎨 Filter optimization for tasks with multiple categories
- 🎨 WebDAV browser upload adaptation
- 🎨 Date recognition optimization: Uses commas and periods to separate time recognition context
- 🎨 Cross-platform text copy optimization
- 🐛 Project Kanban: Editing a task with bound blocks causes the task to update immediately after editing, then revert to the original style, and then revert to the new content, while tasks without bound blocks do not exhibit this behavior

## v6.2.5 / 20260307

- 🎨 更新插件图标，感谢Forrest为插件设计的图标
- 🎨 日历视图支持显示在侧栏
- 🎨 项目看板：支持隐藏已完成的子任务
- 🎨 任务管理侧栏：过滤器支持设置未来x天和每年指定日期
- 🎨 任务管理侧栏：支持删除内置过滤器
- 🎨 任务编辑/查看：优化新建子任务和查看子任务体验，新建/查看子任务放在左下角，方便无需滚动就能看到有几个子任务
- 🎨 新建任务：自动填充选择的项目分类
- 🎨 任务备注：粘贴图片单独存放为文件，避免增加任务数据文件大小
- 🎨 日期智能识别完善
- 🎨 已订阅会员在新设备上可以联网获取已有激活码
- 🎨 任务编辑：绑定到块改为子菜单形式，方便选择绑定已有块、新建标题、新建文档
- 🐛 任务管理侧栏：无法完成修改日期的重复实例
- 🐛 番茄钟：电脑端使用全局番茄钟，思源新建窗口会错误启动一个新番茄钟实例
- 🐛 番茄钟：BrowserWindow随机微休息有时候不会自动关闭，并且需要手动关闭才会弹出系统通知

---

- 🎨 Updated plugin icon, thanks to Forrest for designing the icon for the plugin
- 🎨 Calendar view now supports display in the sidebar
- 🎨 Project Kanban: Supports hiding completed subtasks
- 🎨 Task management sidebar: Filters support setting future x days and specific annual dates
- 🎨 Task management sidebar: Supports deleting built-in filters
- 🎨 Task editing/viewing: Optimized the experience for creating and viewing subtasks; creating/viewing subtasks is placed in the lower-left corner for easy visibility of the number of subtasks without scrolling
- 🎨 Creating tasks: Automatically fills in the selected project category
- 🎨 Task notes: Pasted images are stored separately as files to avoid increasing the size of the task data file
- 🎨 Improved date intelligent recognition
- 🎨 Subscribed members can retrieve existing activation codes online on new devices
- 🎨 Task editing: Binding to blocks changed to a submenu format for easier selection of binding existing blocks, creating new headings, or creating new documents
- 🐛 Task management sidebar: Unable to complete recurring instances with modified dates
- 🐛 Pomodoro Timer: Using the global Pomodoro Timer on the desktop, creating a new window in SiYuan incorrectly starts a new Pomodoro instance
- 🐛 Pomodoro Timer: BrowserWindow random micro-breaks sometimes do not close automatically and require manual closure to trigger system notifications

## v6.2.4 / 20260305

- 🎨 适配思源v3.5.10 emoji弹窗
- 🎨 适配思源安卓/鸿蒙v3.5.10手机端提醒
- 🐛 日历视图：周看板和多日看板暂时不显示任务完成时间，目前有卡死问题，暂时找不到原因

---

- 🎨 Adapted to SiYuan v3.5.10 emoji pop-up window
- 🎨 Adapted to SiYuan Android/HarmonyOS v3.5.10 mobile reminders
- 🐛 Calendar view: Weekly board and multi-day board temporarily do not display task completion time; currently, there is a freezing issue, and the cause cannot be found for now

## v6.2.3 / 20260305

- 🎨 日期智能识别：单个块右键设置任务识别结束时间

---

- 🎨 Smart Date Recognition: Right-click on a single block to set task recognition end time

## v6.2.2 / 20260304

- 🎨 日期智能识别优化：
  - 输入下午11点半到1点，1点应该识别为13点
  - 农历识别优化：输入正月初一，可以识别识别为农历日期，不需要再添加农历前缀
- 🎨 日历上传：如果任务设置了不在日历显示"hideInCalendar": true,，导出ics也不显示
- 🎨 日历上传：导出自定义提醒时间也会在日历软件提醒
- 🎨 日历视图：+x弹窗位置调整，不超出日历视图外
- 🎨 番茄钟：各个声音支持设置音量
- 🐛 平板端不支持 rgb(from rgb(255, 0, 0) r g b / 0.15);这种语法来设置背景色透明度，需要兼容任务上色样式
- 🐛 平板端无法长按触发右键菜单
- 🐛 如果设置一天开始时间为03：00，凌晨不显示事项通知

---

- 🎨 Optimized Date Intelligent Recognition:
  - Input "11:30 PM to 1:00" should recognize 1:00 as 13:00
  - Optimized Lunar Calendar Recognition: Input "the first day of the first lunar month" can be recognized as a lunar date without needing to add the "lunar" prefix
- 🎨 Calendar Upload: If a task is set to not display in the calendar with "hideInCalendar": true, it will also not show when exporting to ics
- 🎨 Calendar Upload: Exported custom reminder times will also trigger reminders in calendar software
- 🎨 Calendar View: Adjusted the position of the +x popup to not extend beyond the calendar view
- 🎨 Pomodoro Timer: Each sound effect now supports volume settings
- 🐛 Tablet devices do not support the syntax `rgb(from rgb(255, 0, 0) r g b / 0.15)` for setting background color transparency; compatibility with task coloring styles is required
- 🐛 Tablet devices cannot trigger right-click menus via long press
- 🐛 If the day start time is set to 03:00, task notifications are not displayed in the early morning hours

## v6.2.1 / 20260301

- 🎨 任务侧栏支持多选：Ctrl+Click触发多选模式，Shift+Click可区域选择
- 🎨 任务管理页面的「显示以完成子任务」需要在所有筛选项都显示和作用
- 🎨 日历订阅：新建订阅弹窗优化，适配小屏幕
- 🎨 日历订阅：订阅的日程支持时间提醒
- 🎨 粘贴新建任务如果标题只为`<br />`，认为是空行需要跳过，而不创建任务
- 🎨 粘贴新建子任务：支持Ctrl+Enter快速新建子任务
- 🐛 日历摘要：当周跨月时，本周日期计算错误
- 🐛 如果思源开了多个新窗口，任务提醒会错误提醒多次

---

- 🎨 Task sidebar supports multi-selection: Ctrl+Click triggers multi-select mode, Shift+Click enables area selection
- 🎨 The "Show completed subtasks" option on the task management page should be displayed and functional across all filter conditions
- 🎨 Calendar subscription: Optimized the new subscription pop-up window for better adaptation to small screens
- 🎨 Calendar subscription: Subscribed events now support time reminders
- 🎨 When pasting to create a new task, if the title is only `<br />`, it is considered an empty line and will be skipped without creating a task
- 🎨 Pasting to create a new subtask: Supports Ctrl+Enter for quick creation of subtasks
- 🐛 Calendar summary: Incorrect date calculation for the current week when it spans across months
- 🐛 If multiple new windows of Siyuan are opened, task reminders may be triggered incorrectly multiple times

## v6.2.0 / 20260301

- ✨ 日历上传：支持webdav服务器上传
- 🐛 任务编辑：持续多少天丢失

---

- ✨ Calendar upload: Supports WebDAV server upload
- 🐛 Task editing: Duration in days lost

## v6.1.7 / 20260301

- ✨ 任务提醒和番茄钟结束提醒支持安卓端系统通知，需要思源笔记v3.5.9及以上版本
- 🎨 日期智能识别：优化时间段日期识别和识别后的时间去除效果
- 🎨 日期智能识别：识别日期后标题移除日期，支持设置移除日期和时间，还是只移除日期
- 🎨 日历订阅和日历上传：支持设置每天固定时间同步
- 🎨 绑定块新建标题、新建文档优化，如果任务有备注，新建标题和新建文档要自动填充备注内容
- 🎨 查看块绑定任务：显示结束时间
- 🐛 备注、粘贴新建任务粘贴多行会合并为一行

---

- ✨ Task reminders and Pomodoro timer end notifications now support Android system notifications, requires SiYuan Note v3.5.9 or higher.
- 🎨 Smart date recognition: Optimized date range recognition and the effect of removing recognized time.
- 🎨 Smart date recognition: After recognizing a date, remove the date from the title; supports setting whether to remove both date and time, or only the date.
- 🎨 Calendar subscription and calendar upload: Supports setting a fixed daily sync time.
- 🎨 Optimized creating titles and documents for bound blocks: If a task has notes, the new title or document should automatically fill in the note content.
- 🎨 View tasks bound to blocks: Display the end time.
- 🐛 Notes, pasting to create new tasks: Pasting multiple lines will merge into a single line.

## v6.1.6 / 20260228

- 🎨 帮助文档：将帮助文档链接改为知乎专栏

---

- 🎨 Help Documentation: Changed help documentation link to Zhihu Column

## v6.1.5 / 20260228

- 🐛 vip：丢失 VIP 弹窗的文本内容

---

- 🐛 vip：Missing text content of the VIP pop-up

## v6.1.4 / 20260228

- 🎨 日历视图：优化农历节日显示，单行显示，太长自动缩略
- 🎨 项目看板：子任务排序更新不改变任务状态
- 📝 日历上传：S3同步推荐阿里云，不推荐七牛云

---

- 🎨 Calendar View: Optimized display of lunar holidays, showing them in a single line and automatically truncating if too long
- 🎨 Project Kanban: Updating subtask sorting does not change the task status
- 📝 Calendar Upload: Recommending Alibaba Cloud for S3 synchronization, not recommending Qiniu Cloud

## v6.1.3 / 20260228

- 🎨 日历视图：看板样式也支持显示任务完成时间
- 🎨 日历视图：默认不显示分类图标和项目信息
- 🎨 日历视图：优化节假日显示，样式改为圆形徽章
- 🎨 日历视图：订阅日历的emoji添加背景色和圆角
- 🎨 日历视图：重复日程在日历显示优化，把🔄移动在任务标题前
- 🎨 日历视图：多天视图点击today，依然要保持today是第二天，第一天是昨天
- 🎨 任务编辑：编辑子任务，所属父任务置顶
- 🎨 日历视图：最多显示2个重叠事件
- 🎨 插件设置：添加帮助文档
- 🎨 禁用插件时监听事件需要全部清理

---

- 🎨 Calendar View: Kanban style now supports displaying task completion time
- 🎨 Calendar View: Category icons and project information are hidden by default
- 🎨 Calendar View: Optimized holiday display, style changed to circular badges
- 🎨 Calendar View: Added background color and rounded corners to emojis in subscribed calendars
- 🎨 Calendar View: Optimized display of recurring events in the calendar, moved 🔄 to the front of the task title
- 🎨 Calendar View: In multi-day view, clicking "today" still keeps "today" as the second day, with the first day being yesterday
- 🎨 Task Editing: When editing subtasks, the parent task is pinned to the top
- 🎨 Calendar View: Display a maximum of 2 overlapping events
- 🎨 Plugin Settings: Added help documentation
- 🎨 When disabling the plugin, all monitored events need to be cleared

## v6.1.2 / 20260228

- 🎨 vip：终身会员的激活时间显示为终身会员key生成时间，不考虑其他key的累加时间
- 📝 vip：vip设置添加答疑交流方法
- 🎨 订阅日历：完善设置，添加帮助文档
- 🐛 日历上传：使用思源S3设置，同时自定义bucket，没有使用自定义的bucket
- 🐛 日历上传：不开启定时同步无法显示S3设置
- 🐛 日历上传：手动上传 ICS 到云端，没有自动更新ICS 云端链接

---

- 🎨 vip: The activation time for lifetime members is displayed as the generation time of the lifetime membership key, without considering the cumulative time of other keys.
- 📝 vip: Add Q&A communication methods in vip settings.
- 🎨 Subscription Calendar: Improve settings and add help documentation.
- 🐛 Calendar Upload: When using Siyuan S3 settings and customizing a bucket, the custom bucket is not utilized.
- 🐛 Calendar Upload: S3 settings cannot be displayed without enabling scheduled synchronization.
- 🐛 Calendar Upload: Manually uploading ICS to the cloud does not automatically update the ICS cloud link.

## v6.1.1 / 20260227

- 🎨 块菜单：列表块右键菜单支持批量将列表项转为任务
- 🎨 订阅日历：在日历视图的排序按照订阅排序置顶展示
- 🎨 订阅日历：支持设置是否在四象限和任务侧栏显示
- 🎨 日历视图：按项目、分类上色，border需要改为优先级颜色，如果无优先级，则按项目、分类颜色上色
- 🎨 新建绑定块：新建文档默认路径修改
- 🐛 订阅日历：定时更新订阅日历报错
- 🐛 任务侧栏：修复侧栏任务拖拽排序无法保存
- 📝 vip：学生优惠需要用教育邮箱发送学信网证明邮件

---

- 🎨 Block Menu: Right-click menu for list blocks now supports batch conversion of list items into tasks
- 🎨 Subscribed Calendars: In calendar view, sorting now prioritizes subscribed calendars and displays them at the top
- 🎨 Subscribed Calendars: Added option to control display in the four quadrants and task sidebar
- 🎨 Calendar View: Color coding by project and category; border color now reflects priority color. If no priority is set, color is based on project or category
- 🎨 New Bound Block: Modified default path for new document creation
- 🐛 Subscribed Calendars: Fixed error in scheduled updates for subscribed calendars
- 🐛 Task Sidebar: Fixed issue where drag-and-drop sorting in the sidebar tasks could not be saved
- 📝 VIP: Student discounts require sending an email with a verification from the China Higher Education Student Information (CHSI) using an educational email address

## v6.1.0 / 20260227

- 🌐 完善i18n
- 🎨 番茄钟：吸附到屏幕边缘emoji🧲改为⬅️ ➡️ ⬆️ ⬇️
- 🎨 日历视图：支持单独显示任务完成时间
- 🎨 日历视图：多天视图支持配置天数
- 🎨 项目看板：筛选日期优化，筛选今日和明日，应该是根据任务起始日期是否属于任务范围进行筛选，而不是仅靠起始日期
- 🐛 milkdown 粘贴内容，会错误添加换行

---

- 🌐 Improve i18n
- 🎨 Pomodoro: Change the "snap to screen edge" emoji 🧲 to ⬅️ ➡️ ⬆️ ⬇️
- 🎨 Calendar view: Support displaying task completion time separately
- 🎨 Calendar view: Multi-day view supports configurable number of days
- 🎨 Project board: Optimize date filtering; filtering for today and tomorrow should be based on whether the task's start date falls within the task range, not solely on the start date
- 🐛 milkdown: Pasting content incorrectly adds line breaks

## v6.0.4 / 20260225

- 🎨 项目看板：任务状态看板和任务列表分组看板支持隐藏没有进行中、没有今日任务的分组
- 🎨 项目看板：限制分组最大宽度
- 🐛 思源笔记v3.5.8 全局番茄钟关闭会错误导致思源窗口也关闭

## v6.0.3 / 20260224

- 📝 会员优惠说明：思源笔记开发者（在思源集市上架作品或为思源贡献PR被采纳）或在校学生，凭相关证明可享6折优惠。

## v6.0.2 / 20260224

- 🎨 粘贴创建子任务：修复设置多个任务参数没有起作用，支持通过参数设置提醒时间
- 🎨 项目看板：支持隐藏没有进行中、没有今日任务的分组
- 🎨 任务管理侧栏和日历视图：支持显示只有截止日期的任务
- 🎨 日历视图支持创建子任务和查看父任务
- 🐛 任务编辑：无法选择项目

## v6.0.1 / 20260224

- 🎨 付费功能：添加激活码使用须知

## v6.0.0 / 20260224

- ✨ 付费功能上线
- 🎨 日历视图添加跳转日期按钮
- 🎨 块右键设置任务：块创建任务优化，如果一个块的父块、同级标题、文档设置过任务，且设置了分类、项目、分组、里程碑，会默认填充
- 🎨 任务侧栏、日历视图、项目看板：块、文档支持直接拖入快速创建任务
- 🎨 任务侧栏：到了新的一天，自动刷新任务管理侧栏
- 🎨 任务管理侧栏和四象限：显示任务的项目分组名
- 🎨 任务编辑：按Ctrl+Enter快速完成保存关闭弹窗
- 🎨 任务编辑：选择项目、分组、里程碑支持搜索
- 🎨 编辑重复实例的ghost子任务编辑完善
- 🎨 番茄钟：番茄钟声音优化，添加更多声音预设，支持快捷上传声音文件
- 🎨 番茄钟：全局番茄钟吸附模式实现鼠标穿透
- 🎨 番茄钟：DOM窗口支持吸附模式
- 🎨 添加onDataChanged监听：插件数据同步后，检测数据不一致，自动加载数据，而不会导致插件重启
- 🎨 项目看板支持直接编辑项目信息
- 🎨 项目分组看板的筛选里程碑隐藏已归档里程碑
- 🎨 查看块绑定任务优化：添加编辑任务按钮，编辑任务后自动更新任务列表
- 🎨 文档查看任务，没有设置日期，不要显示日期，而不是显示invalid date
- 🐛 项目分组看板，归档分组后，分组没有正确隐藏

## v5.5.3 / 20260212

- 💄 任务编辑：设置项调整，把任务时间相关设置提前
- 💄 任务管理侧栏：项目单独一行，与分类区别开
- 📝 番茄钟全局弹窗提醒设置项文案优化
- 🎨 ics 导出优化，使用end参数而不是duration参数生成ics，避免全天事件会出现P1DT这样格式，导致小米无法导出。移除小米兼容格式，因为目前导出的ics同时兼容google calendar、outlook、小米日历。

## v5.5.1 / 20260212

- 🎨 任务编辑：为链接输入框右边添加一个在浏览器打开按钮
- 🎨 粘贴新建任务支持Markdown渲染

## v5.5.0 / 20260211

- ✨ 重复任务支持创建子任务：对当前父子任务设置重复周期，就会一键转为重复父子任务，每个重复实例可单独新增、删除子任务
- 🎨 任务管理侧栏：支持拖动任务到项目看板，快速设置为项目任务
- 🎨 日历视图：视图样式优化，应用到全局
- 🎨 优化移动端的日历视图、四象限、项目看板样式
- 🎨 四象限面板：拖动排序优化
- 🎨 项目看板：优化分组吸顶样式
- 🎨 新建/编辑任务时可以勾选"不在日历视图显示", 适合隐藏一些日常琐事和每日重复习惯
- 🎨 查看子任务弹窗：优化排序，编辑子任务后立即刷新
- 🎨 查看子任务弹窗：支持粘贴新建子任务

## v5.4.1 / 20260210

- 🎨 任务编辑：每周重复支持每隔x周重复
- 🎨 任务编辑：优化手机端样式
- 🎨 任务编辑：优化备注富文本渲染，不被渐进学习、番茄工具箱插件影响
- 🎨 任务摘要对重复实例的番茄钟统计优化
- 🎨 优化备注的Markdown渲染任务列表样式
- 🎨 四象限：优化移动端样式

## v5.4.0 / 20260210

- ✨ 任务管理侧栏：新增过滤器自定义功能
- ✨ 日历视图新增显示设置，支持过滤任务，自定义跨天任务、重复任务是否显示
- 🎨 任务编辑弹窗：新增持续天数设置
- 🎨 优化里程碑任务列表显示完成任务的样式
- 🎨 里程碑支持设置起始和结束日期
- 🎨 里程碑绑定块支持编辑里程碑和查看任务
- 🎨 任务管理侧栏和项目看板任务折叠状态持久化
- 🎨 日历视图筛选项目和分类的时候，番茄专注记录也要跟着筛选
- 🐛 日历视图重复实例的番茄钟记录无法查看原任务
- 🎨 优化日历视图拖动重复实例弹窗提示：已改变的实例不再弹窗提示应用到全部实例
- 🎨 日历视图重复实例的优先级正确显示
- 🎨 项目看板支持右键设置日期
- 🐛 任务管理侧栏右键调整日期，对于重复实例任务的日期没有调整成功
- 🎨 备注使用milkdown渲染markdown
- 🎨 任务备注支持快捷编辑
- 🎨 任务管理：添加本周任务
- 🐛 每日通知目前会错误一直通知

## v5.3.8 / 20260204

- 🎨 项目管理：删除项目，自动关闭项目看板标签页
- 🎨 日历视图今日日期样式优化：添加边框
- 🎨 项目看板：优化编辑任务性能
- 🎨 项目看板支持显示提醒时间
- 🎨 任务编辑：优化添加提醒时间交互
- 🐛 今日任务统计错误：每日重复任务错误统计了明日重复任务
- 📝 界面文字：优化每日可做功能提示

## v5.3.7 / 20260205

- 🎨 优化任务提醒机制：只提醒当前事项，过期事项不再提醒，避免多端同步时插件因为保存提醒数据写入数据导致旧数据覆盖新数据，任务数据丢失

## v5.3.6 / 20260203

- 🐛 任务管理侧栏：任务勾选，解除父子任务、设置优先级没有自动刷新 [#278](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/278)

## v5.3.5 / 20260131

- 🎨 项目看板：里程碑管理弹窗支持查看任务
- 🎨 项目看板：筛选里程碑，已归档的里程碑显示为暗色

## v5.3.4 / 20260131

- 🎨 番茄钟继承原来任务保存整分钟时长
- 🎨 番茄钟继承保持窗口位置和模式
- 🐛 番茄钟：吸附模式进度条初始化错误计算为今日专注进度而不是当前番茄钟进度
- 🎨 项目看板：继续优化里程碑筛选体验

## v5.3.3 / 20260131

- 🎨 项目看板：在任务状态看板，分组的里程碑筛选只显示当前这个分组有的里程碑，而不用把这个分组的所有里程碑都显示出来
- 🎨 项目看板：优化里程碑筛选弹窗位置
- 💄 项目看板：优化已开始标签颜色
- ⚙️ 新建标题分组的默认层级默认层级改为1
- 🐛 项目看板：修复分组和里程碑拖拽排序位置不正确的问题

## v5.3.2 / 20260131 项目看板里程碑和分组支持快速新建块并绑定

- 🎨 项目看板：分组支持新建块并绑定，设置添加新建标题时默认标题层级
- 🎨 项目看板：里程碑支持新建块并绑定，设置添加新建标题时默认标题层级
- 🎨 项目看板：优化分组归档，如果分组已归档，分组未完成的任务直接隐藏，而不是显示在未完成
- 🎨 项目看板：里程碑全选等于不筛选，避免新增里程碑，任务设置这个新里程碑，导致任务消失

## v5.3.1 / 20260130 项目看板里程碑交互优化

- 🎨 项目看板：如果里程碑绑定了块，任务详情显示的里程碑支持悬浮预览块
- 🎨 项目看板：优化分组里程碑交互，筛选里程碑按钮添加管理里程碑按钮
- 🎨 项目看板：里程碑筛选优化，当任务没有自己的里程碑且有父任务时，查找父任务的里程碑
- 🎨 项目看板：里程碑支持备注
- 🎨 项目看板：里程碑支持新建绑定块
- 🎨 项目看板：分组支持归档
- 🎨 重复实例完成时间正确显示
- 🎨 项目看板：ctrl+click快速进入多选模式，esc退出

## v5.3.0 / 20260130 项目看板支持设置里程碑

- ✨ 项目看板：支持设置里程碑，用于版本记录
  - 🎨 每个分组设置单独里程碑
  - 🎨 每个里程碑可绑定块
  - 🎨 绑定块适配里程碑，如果任务添加了里程碑，并且里程碑绑定了块，则任务绑定块父块优先使用里程碑绑定块
    - 如果里程碑绑定的块是文档，右键菜单的绑定块新建文档的文档路径优先使用该文档路径，再使用父任务、分组等绑定块文档路径
    - 如果里程碑绑定的块是标题，右键菜单的绑定块新建标题的父块优先使用该id，再使用父任务、分组等绑定id
  - 🎨 新建/编辑任务支持设置里程碑
  - 🎨 粘贴批量新建任务支持项目里程碑
- 🎨 项目看板：支持任务列表视图，把单个分组的任务统一显示，不按状态显示
- 🎨 项目看板：把管理项目状态、管理分组、管理标签放入更多按钮，点击显示子菜单
- 🎨 项目看板：顶栏添加一个筛选按钮，支持根据日期、标签进行筛选
- 🎨 项目看板：批量选择的悬浮工具栏需要添加一个退出多选按钮
- 🎨 项目看板：支持重复实例拖动调整排序、分组、状态
- 🎨 项目看板：父子任务设置同步优化
  - 如果父任务设置日期为今天，状态不是进行中，需要自动设置其状态为进行中，子任务也要设置状态为进行中
  - 父任务拖动调整状态和分组，需要同时设置子任务的状态分组
  - 调用弹窗修改父任务所属项目、状态、分组都需要改变
- 🎨 编辑/新建任务弹窗
  - 📝 界面文字：快速设置→提醒时间预设
  - 🎨 新建任务：在标题下方添加一个粘贴自动识别日期，根据自动识别日期的全局设置自动设置开启或不开启，不开始粘贴标题不自动识别日期
  - 🎨 新建编辑任务优化：
  - 🎨 新建/编辑任务的设置时间和提醒时间交互优化
    - 把日期和时间拆成两个单独组件，可以单独设置日期和时间，默认不设置时间，时间组件右边需要添加一个清除按钮
    - 设置提醒时间改为添加按钮才显示相关组件
- 🎨 项目看板和任务管理侧栏的排序菜单优化：统一优先级放在最前，降序放在升序前
- 🎨 日历上传设置支持任务状态筛选：选项有全部任务、已完成任务、未完成任务
- 🐛 任务管理侧栏：每日可做任务右键点击今日已完成和今日忽略不会刷新
- 🐛 快速调整日期不生效

## v5.2.0 / 20260129 项目看板支持自定义任务状态

- ✨ 项目看板：支持自定义任务状态
- 🎨 项目看板：右键菜单添加「设置状态」
- 🎨 项目看板：在各个状态分组列都添加新建按钮和粘贴新建按钮
- 🎨 项目看板：支持多选操作
  - 可以批量设置任务日期、状态、分组，批量删除任务
  - 支持按住shift进行区域多选
- 🎨 项目看板：删除分组时支持选择删除时是否移动任务到其他分组
- 🎨 项目看板：调整分组样式，居中对齐
- 🎨 项目看板：粘贴新建任务，支持设置项目分组和状态
- 🎨 项目看板：优化任务完成、删除任务的绑定块属性更新和移除
- 🎨 项目看板：重复实例支持右键设置分组和标签
- 🎨 项目管理侧栏：统计适配项目自定义任务状态
- 🎨 任务管理侧栏：项目看板的任务拖动到任务管理侧栏的样式优化
- 🎨 粘贴新建子任务：点击新建后显示调用进度条弹窗
- 🎨 绑定块弹窗：支持粘贴块引用和块链接进行绑定
- 🎨 绑定块：添加的打开项目看板按钮和查看绑定任务，性能优化
- 🎨 绑定块：打开项目看板按钮悬浮显示项目名
- ⚙️ 默认不启用每日统一通知
- 🐛 日历视图Tab在后台不会自动更新任务
- 🐛 批量添加块任务无法对一个块重复添加不同任务
- 💻 统一任务id格式
- 💻 `utils/i18n.ts`文件重命名为`pluginInstance.ts`，`i18n`函数名优化，从`t`改为`i18n`

## v5.1.1 / 20260128

- 🎨 自定义分组看板，如果没有未分组任务，则不显示未分组column
- 🎨 继承番茄钟，会记录先前任务的专注数据，避免继承之后，只有继承任务才有番茄数据
- 🎨 任务管理侧栏性能优化
  - reminderPanel触发的reminderUpdate不要触发自己面板更新
  - 添加文档标题缓存：为了避免获取reminder-item__doc-title时的跳动，需要缓存当前Tab下的块标题，除非点击刷新按钮，否则用缓存的块标题
- 🎨 补录番茄钟支持设置结束时间
- 📝 界面文字优化：优化项目分组文字描述
- 📝 界面文字优化：提醒改为任务
- 🐛 补录番茄钟没有更新缓存和界面
- 🐛 重启思源没有加载番茄统计数据，需要点击刷新按钮才加载
- 🐛 修复未来七天筛选逻辑：只要任务时间跨度包含未来七天就显示，不再要求任务起始时间必须在未来七天内

## v5.1.0 / 20260128 优化插件性能，比之前丝滑太多

- 🎨 优化插件数据读取和保存性能
  - 任务数据
  - 项目数据
  - 习惯数据
  - 任务和项目分类数据
  - 番茄钟数据
  - 订阅日历数据
  - 节假日数据
- 🎨 项目看板支持拖动到任务管理侧栏今日任务设置为今日任务，拖动到明日任务设置为明日任务
- 🎨 粘贴列表新建子任务重构，支持临时设置是否识别日期和移除日期
- 🎨 设置绑定块属性性能
- 🎨 优化绑定块按钮添加稳定性
- 🎨 优化添加大纲前缀性能
- 🎨 优化日历删除性能
- 🐛 项目看板拖动分组没有自动更新排序
- 🎨 优化番茄钟统计：统计视图也需要计算未完成完整时长的番茄数

## v5.0.2 / 20260126

- 🎨 项目看板自定义分组header吸顶
- 🎨 项目看板自定义分组header支持设置背景色
- 🎨 优化任务侧栏新建
- 🐛 任务侧栏计数统计错误
- 🐛 切换到吸附模式无法完成番茄
- 🐛 项目看板任务状态看板新建任务外观错误

## v5.0.1 / 20260125

- 🎨 番茄钟统计优化

  1. 倒计时中断番茄认为是一个番茄
  2. 正计时番茄，都认为是完整番茄，只要计时超过番茄时长，番茄数按实际时长计算，小于番茄时长，认为是一个番茄

  番茄计数的意义，记录自己用了几个连续时间进行任务，不追求非要用完整的长时间去做一个任务，给自己利用片段时间完成任务的正反馈，积极的奖励比惩罚更容易养成习惯、完成任务。

  如果觉得一个时间就进行了几分钟，没必要算作番茄，在中断番茄钟的时候，就应该选择不记录
- 🐛 startPomodoro继承已有BrowserWindow番茄钟存在问题

  1. 没有询问是否继承时间的confirm弹窗
  2. 任务标题没有改变
  3. 番茄声音会丢失

## v5.0.0 / 20260124

- ✨ 日历视图支持显示番茄钟记录
- ✨ 添加每日可做功能，用于显示没有明确日期的长期任务
- 🎨 项目支持设置和显示多分类
- 🎨 任务可以设置多分类
- 🎨 优化任务摘要，支持显示有当日番茄钟记录的其他日期任务，支持显示总番茄
- 🎨 日历视图显示全部状态、还是完成状态还是未完成需要持久化
- 🎨 重复事件的番茄钟统计优化
  - 支持显示重复系列的总番茄
  - 编辑系列支持查看所有番茄
- 🎨 全局番茄钟，思源刷新后还可以继续计时，支持吸附模式
- 🎨 全局番茄钟吸附模式优化：之前的方式实际上宽度不对，只是把窗口移到外部，现在宽度依然无法调整，但是进度条以外设置为透明色
- 🎨 全局番茄钟支持主题配色
- 🐛 全局番茄钟静音按钮无法使用
- 🎨 新建任务允许空标题，自动将任务设置为未命名任务
- 📝 添加国外用户赞赏方法
- 🐛 新建快速提醒，输入块id进行绑定，没有自动获取root_id，用于docId记录
- 🐛 修复DocumentReminderDialog无法显示问题

## v4.7.6 / 20260123

- 🎨 粘贴任务支持日期识别
- 🎨 日期智能识别增强：支持识别截止日期
- 🎨 日历视图的今日判断需要使用getLogicalDateString
- 🎨 项目看板和任务侧栏使用getLogicalDateString来判断是否是今天
- 🎨 多选块优化：如果设置了导出标题，需要去掉第一行
- 🎨 使用绑定块，新建标题和文档后，会往quickBlockInput插入id，但是没有触发quickBlockPreview预览
- 🎨 任务管理侧栏性能优化：新建任务直接渲染
- 🎨 项目看板修改自定义分组刷新优化
- 🎨 项目看板性能优化
  - 任务完成直接渲染
  - 绑定块直接渲染
  - 编辑任务直接渲染
  - 完成任务直接渲染
- 🎨 项目侧栏支持合并项目
- 🎨 新建任务和删除任务只更新项目侧栏所属项目更新

## v4.7.5 / 20260123

- 🎨 项目看板优化：自定义分组看板，进行中、短期、长期三个kanban-column-header都添加新建按钮和粘贴新建按钮功能，方便新建任务
- 💄 美化项目看板样式，边框加粗
- 🎨 日历视图默认按优先级上色

## v4.7.4 / 20260123

- 🐛 新用户无法新建任务的问题
- 🎨 优化项目自定义分组暂无自定义分组样式
- 💄 优化日历视图在时间轴划选新建任务样式
- 🎨 优化编辑任务的warning

## v4.7.3 / 20260122

- 🔥 项目看板保存改回加载全部数据

## v4.7.1 / 20260121

- 💄 美化项目看板样式

## v4.7.0 / 20260121

- ✨ 日历视图支持显示农历
- ✨ 日历视图内置节假日、补班信息
- 🎨 日历视图全天事件支持自定义排序
- 🎨 日历视图时间轴的全天事件显示栏支持调整高度

## v4.6.3 / 20260120

- 🎨 番茄钟：中断的番茄钟也计时，但是不认为是一个番茄
- 🎨 增强项目看板性能
  - 不反复加载文件数据：reminderUpdated触发刷新时，this.reminderData更新为最新数据，其他时候都用this.reminderData缓存的数据
  - 加载文件数据优化：获取数据只获取项目里的任务，不获取额外任务
  - 拖动任务调整分组和状态性能增强
  - 删除任务是直接移除DOM，后台存储数据
  - 拖动排序，直接更改DOM，后台保存数据
  - 新增任务也是直接获取新建的任务数据，新增DOM，而不需要加载全部数据

## v4.6.2 / 20260120

- 🎨 任务摘要优化复制
- 🎨 任务摘要显示已完成时间，优化今日任务判断
- 🎨 今日已完成识别优化
- 🎨 docker会丢失数据，尝试使用loadData和saveData 保存数据 #250
- 🎨 全局番茄钟：番茄钟短时休息结束后自动切换到工作时间状态

## v4.6.0 / 20260118

- 🎨 任务摘要支持显示父子任务、预计番茄、重复事件显示优化
- 🎨 优化番茄钟时间和数量统计
- 🎨 任务支持预计番茄钟时长
- 🎨 全局番茄钟各种细节和bug优化
- 🎨 番茄钟：今日专注时长不显示进度条
- 🎨 随机提示音改名随机微休息
- 🎨 任务侧栏右键快速设置日期 (#252)，感谢[@lisontowind](https://github.com/lisontowind)贡献
- ⏪ 日历 all-day区域取消最大高度设置

## v4.5.2 / 20260112

- 📝 优化任务摘要
- 🎨 优化番茄钟双击编辑样式
- 🐛 BrowserWindow模式番茄钟：修复吸附模式和mini模式继承问题
- 🎨 改进openPomodoroEndWindow和RandomNotificationWindow仅在电脑桌面端才启用，因为手机端和浏览器端没有electron环境无法打开
- 🐛 番茄钟BrowserWindow模式中途会突然没有工作背景音声音
- 🐛 番茄钟BrowserWindow模式，关闭随机微休息的BrowserWindo会错误把番茄钟也关闭
- 🎨 番茄钟：如果无法创建BrowserWindow，改用DOMWindow

## v4.5.0 / 20260110

- ✨ 任务侧栏支持筛选所有未完成和无日期任务
- ✨ 任务支持查看番茄钟数据和补录番茄钟
- ✨ 重构番茄钟：电脑端默认为全局窗口，可在其他应用显示，支持吸附到屏幕右侧不遮挡内容
- 🎨 习惯重复优化，删除自定义，每年重复支持设置日期
- 🎨 任务重复优化
  - 优化每周、每月、每年重复，删除自定义重复
  - 优化ics生成重复实例，当任务设置为每周特定几天重复时，如果起始日期（date）不在指定的星期列表中，ICS 生成会错误地在起始日期显示一个日程
- 🎨 订阅任务支持勾选完成
- 🎨 订阅日历任务如果过期，自动完成
- 🎨 日历订阅和日历上传频率支持设置为手动
- 🎨 电脑端且开启了系统通知时，不显示思源内部通知；手机端始终显示内部通知
- 🎨 ics订阅日历全天事件识别优化
- 🎨 ics订阅支持webcal://订阅
- 🎨 ics 订阅重复事件自动完成
- 🎨 日历视图支持多天视图：默认显示最近7天，今天放在第二天
- 🎨 addBlockProjectButtonsToProtyle切换文档再切换回来，会重复添加 block-bind-reminders-btn
- 🎨 日历视图优化复制副本功能
- 🎨 任务摘要支持筛选，显示番茄钟和习惯打卡
- 🎨 日历视图支持隐藏分类和项目信息
- 🎨 日历视图限制周日时间轴视图 all day最大高度
- 🎨 优化任务时间排序：无日期任务始终在最后
- 🐛 项目看板，父任务完成子任务都要完成
- 🐛 创建任务，标题粘贴内容，会错误把当前已有内容清空
- 🐛 项目看板修改后，标签丢失
- 🐛 新建项目后再编辑，会错误把quickid做为绑定块id显示，应该只有blockid才是绑定块id

## v4.4.0 / 20251229

- 🎨 编辑任务支持添加一个显示子任务按钮，点击之后打开弹窗，显示子任务，并支持新建、排序、删除、编辑子任务。
- 🎨 日历视图优化
  - 优化订阅日历样式：改为不显示checkbox，🗓️代替checkbox
  - 选项hover优化
  - 选中列表样式，点击年月不切换问题
  - 优化绑定块样式，添加虚线，悬浮可查看块内容
- 🎨 增加任务时间统计视图 ([#230](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/230))，感谢[ebAobS](https://github.com/ebAobS)贡献

## v4.3.2 / 20251228

- 🎨 日历视图优化：响应式布局优化
- 🎨 日历视图优化：显示项目名和分组名
- 🎨 日历视图支持多选项目和分类
- 🎨 日历视图优化：支持时间轴、列表、看板视图

## v4.3.1 / 20251228

- 🐛 项目管理侧栏已完成数目无法统计
- 🐛 项目看板计数优化

## v4.3.0 / 20251228

- 🎨 项目看板支持搜索
- 🎨 项目看板支持拖动到日历
- 🚀 优化项目看板性能
- 🎨 优化ics定时云端同步设置交互
  - 定时上传开关放在定时时间上方，只禁用定时时间按钮
- 🎨 ics同步上传设置：添加上一次上传时间，显示icsLastSyncAt
- 🎨 改进快速提醒界面
  - 备注放在绑定网页链接下方
  - 粘贴多行文本，只把第一行作为标题，其余行作为备注
  - 粘贴文本时，如果当前任务没有设置时间，粘贴的文本检测到时间，如果启用了自动识别，自动识别日期设置时间
- 🎨 块菜单添加查看绑定块任务选项
- 🎨 添加迁移功能，绑定块需要添加custom-bind-reminders属性
- 🎨 优化 addBlockProjectButtonsToProtyle 性能
- 🎨 改进多选块批量添加任务：多选块包括标题时，只把标题作为任务标题，内容可选择作为备注，以及自动识别内容日期（如果开启了日期自动识别功能）
- 🎨 任务侧栏拖动到日历视图优化：最小是5分钟间隔，不出现19:03这种时间
- 🎨 日历视图：优化项目筛选下拉框

## v4.2.0 / 20251224

- 🎨 支持绑定块新建标题，绑定块支持搜索文档和标题块
- 🎨 设置添加静默上传ics文件设置
- 🎨 优化ics上传逻辑：检测事件有没有新生成（reminder.json时间是否新于上一次同步时间）。没有新生成则不上传（但还要更新上一次同步时间）
- 🎨 支持设置绑定标题的完成状态样式
- 🎨 quickreminder 把绑定块id清空保存要删除docid
- 🎨 quickreminder 如果绑定块粘贴块引用时，标题输入框为空，需要自动获取块标题到标题

## v4.1.1 / 20251223

- 🎨 优化日历视图列表交互：
  - 改进switchViewType，目前周视图和日视图的switchViewType是分别记忆的，不要分别记忆，switchViewType直接控制周视图和日视图显示风格
  - 优化switchViewType按钮，目前如果窄的话，switchViewType label会变成一列显示，导致撑高

## v4.1.0 / 20251223

- 🎨 日历视图增加更多视图 [#223](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/223)

## v4.0.5 / 20251223

- 🎨 设置插件最低思源版本为3.5.1
- 🎨 支持直接上传ics文件到思源服务器，限制思源版本v3.5.1  [#219](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/219)

## v4.0.4 / 20251223

- 🎨 任务管理侧栏的任务可以直接拖动到日历，调整任务时间 [#218](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/218)
- 🎨 任务管理侧栏添加设置，支持设置是否显示已完成的子任务 [#224](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/224)

## v4.0.3 / 20251223

- 🎨 日历视图优化：
  - 修复日历拖动重复渲染问题
  - 全天事件拖动为定时事件，fullcalendar是有默认时间跨度的，1小时，而目前把全天事件拖动到某个时间点，没有给这个事件设置结束时间，导致刷新之后事件变短
- 🎨 ics订阅刷新优化：不需要每次启动都拉取，根据lastSync来定时拉取

## v4.0.0 / 20251223

- ✨ 支持ics文件导入
- ✨ 支持订阅ics链接

## v3.9.3 / 20251223

- 🎨 mac系统表情文件无法正确加载，改为相对路径 ([#214](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/214))，感谢[QYLexpired](https://github.com/QYLexpired)贡献
- 🎨 增加一天起始时间的设置，增加任务时间统计功能，增加日历快捷键 ([#221](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/221))，感谢[ebAobS](https://github.com/ebAobS)贡献

## v3.9.2 / 20251223

- 🎨 改进S3设置：添加自定义域名，使用思源S3设置，还可以设置bucket和S3 存储路径

## v3.9.0 / 20251222

- ✨ 支持使用S3来同步ICS文件

## v3.8.0 / 20251215

- 🎨 支持使用思源API
- 🎨 支持设置日历起始时间

## v3.7.0 / 20251215

- 🎨 支持生成ics文件

## v3.6.2 / 20251215

- 🐛 修复当天时间段编辑丢失时间的问题
- 🎨 支持项目管理绑定块更换 #208

## v3.6.1 / 20251214

- 🐛 项目看板任务数量统计错误 #207
- 🎨 任务状态看板不需要显示status-stable-group-header
- 🎨 优化projectdialog样式

## v3.6.0 / 20251214

- 🎨 项目看板添加项目专属标签功能
- 🎨 项目编辑对话框支持编辑项目颜色 #202
- 🎨 项目看板新建的任务默认在优先级排序下默认放在同一优先级的最后
- 🎨 删除项目，是否删除项目的所有任务 #195
- 🎨 习惯打卡的选项可以标记哪个打卡项不认为是成功打卡 #199
- 🎨 编辑已完成任务，完成时间可以修改 #194
- 🎨 任务编辑支持查看父任务 #198
- 🎨 任务侧栏子任务右键菜单添加解除父子任务关系按钮 #200
- 🎨 任务侧栏今日任务如果把子任务拖拽出来，解除父子任务关系，要添加今日日期，否则就找不到了 #201
- 🎨 日历视图支持ctrl+滚轮放大缩小时间间隔
- 🎨 任务管理拖拽任务排序支持跨优先级排序，自动更改优先级 #204
- 🎨 项目管理拖拽项目排序支持跨优先级排序，自动更改优先级
- 🎨 习惯拖拽排序支持跨优先级排序，自动更改优先级 #205
- 🐛 项目面板编辑任务会错误触发两次更新
- 🐛 单独修改日期的重复实例没有在日历视图日视图和周视图显示（月视图可以正常显示）
- 🐛 正计时如果不到一个番茄钟的时间无法记录 #197

## v3.5.0 / 20251206

- ✨项目自定义分组支持绑定块，点击跳转
- 🎨任务提醒：重复事件，编辑实例没有保存和提醒 [#189](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/189)
- 🎨习惯支持优先级排序
- 🎨习惯统计的月度打卡视图悬浮emoji支持显示备注 [#188](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/188)
- 🎨习惯统计的月度打卡视图支持单击编辑，添加/修改当天的习惯
- 🎨历史打卡，每一天的打卡按时间排序展示
- 🎨今日任务统计数量优化
- 🎨统计打卡天数、月视图打卡完成，需要根据每个习惯的打卡目标，如果打卡次数没有达标，也认为没有完成打卡
- 🎨 优化打包脚本
- 🐛 粘贴创建任务没有添加块书签
- 🐛 日期识别错误识别为农历对应日期 [#191](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/191)
- 🐛日历视图根据项目上色的时候，修改项目上色，日历无法更新项目颜色 [#193](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/193)
- 🐛项目管理计数：在没有项目的情况下提示有1个项目 [#190](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/190)

## v3.4.0 /20251203

- 🚀日历视图加载性能优化 [#170](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/170)
- 🎨日历视图顶栏按钮优化 [#181](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/181)
- 🎨习惯统计优化年度打卡视图 [#175](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/175)
- 🎨改进习惯的时间提醒编辑：编辑不用处理过去的提醒数据
- 🎨编辑习惯打卡支持编辑打卡时间点
- 🎨习惯打卡的查看统计图标设置为iconSparkles
- 🎨习惯打卡打卡状态分布统计根据百分比填充绿色 [#180](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/180)
- 🎨习惯日历统计界面优化 [#185](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/185)
- 🎨番茄钟专注趋势：专注为0m，不应该显示高度 [#179](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/179)
- ⚙设置添加一个打开插件数据文件夹按钮和删除文件夹按钮
- ⚙数据保存优化，精简保存的文件 [#107](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/107)
  在index.js用常量的方式罗列所有要保存的数据文件名
- 🎨状态管理、分类图标使用emoji picker [#182](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/182)
- 🎨优化任务提醒时间编辑和新增
- 🎨batchReminderDialog的编辑调用quickerReminderDialog [#183](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/183)
- 🔥编辑任务删除标题blur自动识别日期功能
- 🎨编辑任务不设置具体时间取消勾选需要保留原来的日期 [#184](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/184)

## v3.3.8 / 20251201

- 🐛创建提醒时，没有给块成功添加书签⏰ [#171](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/171)

## v3.3.7 / 20251201

- 🐛 打包缺失i18n文件 [#169](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/169)
- 🎨随机微休息系统通知自动关闭 [#163](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/163)
- 🎨 习惯提醒支持设置多个时间提醒 [#161](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/161)
- 🎨任务支持设置多个提醒时间 [#162](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/162)
- 🎨习惯统计优化 [#158](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/158)

## v3.3.6 / 20251130

- 🎨习惯侧栏改进：顶部需要sticky [#156](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/156)
- 🎨习惯统计优化 [#158](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/158)
- 🎨历史打卡需要一行一个展示 [#155](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/155)
- 🎨番茄钟记录支持删除 [#159](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/159)
- 🎨番茄钟计数优化：显示总番茄数和今日番茄数 [#119](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/119)
- 🎨任务侧栏渲染bug：展开子任务不显示子任务番茄数，目前需要在展开状态下刷新才显示  [#157](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/157)
- 🎨随机微休息提醒优化 [#154](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/154)
- 🎨如果开启了随机微休息，界面要出现一个骰子🎲图标，在番茄计数右边添加，每次随机微休息休息响起都+1 [#153](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/153)

## v3.3.5 /20251130

- 🎨习惯打卡面板改进
  - 添加打卡按钮
  - 绑定块样式改进
- 🎨项目侧栏：支持单击项目打开项目看板 [#149](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/149)
- 🎨设置里修改番茄钟时间和随机微休息需要更新当前番茄钟 [#147](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/147)
- 🎨 随机微休息最大值默认值改为5分钟

## v3.3.4 / 20251129

- 🎨 设置新增侧栏设置Tab，支持开关任务管理、项目管理、习惯管理侧栏 [#145](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/145)
- 🎨 全天提醒的时间设置优化，支持设置具体时间点，比如09:00  [#144](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/144)
- 🎨 尝试修复「提示音不断重复」 [#133](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/133)
- 🐛 四象限面板勾选任务不会自动移除 [#142](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/142)
- 🐛 随机微休息失效尝试修复 [#30](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/30)
- 🐛 修复习惯提醒消息格式

## v3.3.3 / 20251128

- ✨ 新增习惯打卡侧栏
- ✨ 新增提醒时间设置，可提前提醒任务，而不改变任务时间
- 🎨 日历重复任务拖动优化
- 🎨 日历视图支持筛选完成状态：未完成、已完成、全部
- 🎨 任务管理和项目管理分类筛选优化：支持多选
- 🎨 重复任务需要设置时间才能创建
- 🎨 智能识别日期优化：农历识别，支持“农历7月13”“农历七月13”识别
- ♻️ 重构代码：合并reminderDialog和reminderEditDialog到quickReminederDialog代码

## v3.3.2 / 20251123

- 🎨 重启思源，自定义Tab依然可以显示

## v3.3.1 / 20251123

- 🎨 在发布模式下，用浏览器方式打开思源笔记，应隐藏并禁用 [#128](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/128)
- 🎨 优化addBlockProjectButtonsToProtyle函数 [#130](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/130)

## v3.3 / 20251121

- ✨ 日历视图 周视图支持设置一周开始 [#126](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/126)
- ✨ 绑定块有项目在块属性显示按钮 [#120](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/120)
- 🎨 新建快速提醒在绑定块右边添加一个粘贴块引用/块链接按钮，可以粘贴块引用，获取标题和块id [#123](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/123)
- 🎨 日历显示子任务优化：悬浮需要显示父任务 [#118](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/118)
- 🎨 项目自定义分组看板优化下父子任务成情况：完成的子任务也要显示（参考任务状态看板） [#124](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/124)
- 🐛项目排序kanban-sort-menu样式错乱 [#122](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/122)

## v3.2 / 20251115

- ✨项目搜索优化：支持搜索项目分类、自定义分组搜索项目 [#117](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/117)
- ✨ feat(任务管理): 新增未来任务过滤项,方便修改管理7天以后的未来任务 ([#116](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/116))（感谢[@fetasty](https://github.com/fetasty)贡献）

## v3.1 / 20251113

- 🎨 日历视图筛选分类，点击创建任务，默认填充对应分类
- 🎨 新建子任务不填充时间段信息

## v3.0 / 20251112

- ✨ 日历视图添加筛选只显示某个项目功能 [#114](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/114)
- ✨ 新建子任务支持设置具体时间 [#108](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/108)
- 🐛 绑定块创建文档失败 [#113](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/113)
  尝试修复
- 🐛 四象限已过期N天标签数值计算错误 [#111](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/111)

## v2.4 / 20251101

- 🎨项目看板：新建任务记住上一次的任务状态选择 [#103](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/103)
- 🎨 项目看板：任务状态看板的刷新优化，刷新不跳动 [#100](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/100)
- 🎨任务管理侧栏的刷新优化，刷新不跳动 [#101](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/101)
- 🎨重复事件优化

  - 只显示实例
  - 点击完成默认是完成该实例，而不是原始事件，这样下一个重复实例还能继续进行
  - 重复实例也需要像普通任务一样显示所属项目
  - 重复实例支持单独番茄钟计数

  🎨四象限优化

  - 需要将今天或过去的任务作为进行中任务

## v2.3 / 20251026

- 💄 style(样式): 移除提醒面板高度限制
  - 调整提醒面板样式，移除高度设置
  - 优化悬浮窗口中的提醒面板样式
- ♻️ refactor(项目看板): 默认折叠所有父任务
- ✨ 项目自定义看板的分组支持显示进行中、短期、长期、已完成任务 [#98](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/98)
- 🎨 番茄钟显示优化：直接显示番茄数量🍅 具体数量 [#99](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/99)
- 💄 番茄钟默认窗口不隐藏顶部菜单 [#97](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/97)

## v2.2.1 / 20251023

- 🐛 项目看板自定义分组-修改项目内容后保存保存会丢失分组信息 [#95](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/95)

## v2.2 / 20251023

- ✨ 项目看板支持自定义分组 [#85](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/85)

## v2.1 / 20251022

- ✨ 每日通知支持关闭 [#88](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/88)
- 🎨 新建任务、修改任务允许不设置日期 [#83](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/83)
- 🎨 项目看板优化：进行中判断优化 [#89](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/89)

  - 如果未完成的任务设置了日期，哪怕没有设置为进行中，根据startDate日期为今天或者是未来需要放入进行中列
- 🎨 项目看板新建的任务默认使用项目所属的标签 [#84](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/84)
- 🎨 项目看板任务倒数日显示优化 [#81](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/81)

  1. 如果任务为时间段（同时有startDate和endDate）应该根据endDate显示倒数日，而不是startDate和endDate都显示倒数日，导致错误显示两个倒数日，只显示一个倒数日即可
  2. 明天任务倒数日应该显示为剩1天开始而不是“剩明天开始”
  3. 过去已完成的任务，就不用显示日期倒数日了
- 🎨 重复事件的编辑实例，备注需要复用原始事件的备注 [#78](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/78)
- 🎨 任务管理侧栏添加「昨日已完成」筛选项 [#82](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/82)
- 📝 README补充 #87

  - 知行合一：知识和任务不应该分开
  - 滴答清单更偏向任务管理，管理固定日期的行程，但对于长期项目管理、目标管理的功能不足
  - 任务管理的几个状态

    - 想到什么创建什么任务
    - 专注重要的任务
    - 管理项目，看重项目的整体进展，延迟满足
  - 推荐的使用方式：新建一个项目，设置为项目，添加任务，任务进行中和完成后的笔记放在项目笔记里

## v2.0 / 20251017

- 🎨 四象限面板和项目看板的重复事件显示优化 [#70](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/70)

  1. 重复事件的startdate日期为未来日期存在问题：如果设置StartDate为20251101开始（今天是20251015，也就是设置为未来日期），每月1号的重复事件，任务会出现两个20251101和20251201，startDate为20251001的每月重复任务就不会有这个问题，需要修复
  2. 重复事件的整体逻辑需要修改，只显示实例，不显示原始任务非农历周期任务也不显示原始任务，只显示实例
- 🎨 新建任务、修改任务的设置农历重复优化 [#76](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/76)

  - 点击设置重复弹窗，农历日期（农历日和农历月）都需要重新计算，以防修改startDate之后，农历日期没有变化
- 🎨 任务管理面板拖动排序优化 [#73](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/73)
- ♻️ refactor(日期输入): 为日期输入框添加最大日期限制

  - 在多个日期输入框中设置最大日期为 9999-12-31，确保用户输入的日期不会超出合理范围
  - 输入四位数年份，自动跳到月份，更方便输入日期
- ♻️ refactor(日期验证): 移除立即验证逻辑，改为保存时验证

  - 调整开始日期和结束日期的验证逻辑
  - 优化日期比较方式，确保结束日期不早于开始日期
- 🎨 四象限面板优化：子任务不显示看板状态
- 🎨 四象限面板优化：不渲染已完成的子任务
- 🎨 四象限面板的右键菜单调整
- 🎨 粘贴新建子任务，每个子任务如果没指定优先级，要继承父任务的优先级 [#74](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/74)
- 💄 项目看板和四象限看板日期显示优化

  1. 如果普通任务和重复实例的日期不在今年，需要显示年份
  2. 如果日期已过期，需要显示已过期x天（如果任务只有startDate，根据startDate计算，如果任务有startDate和endDate，根据endDate计算）
- 💄 style(ReminderPanel): 更新提醒面板时间图标

  - 将排序菜单中的时间图标更改为日历图标
  - 更新提醒项中的时间显示图标为日历图标

## v1.9 / 20251015

- 💄 优化日期自动识别对话框样式、
- ✨ 任务管理面板：添加拖拽功能以支持任务排序和父子关系设置
- ✨ 新建任务、修改任务、四象限面板支持设置任务状态：进行中、短期待办、长期待办
- ✨ 四象限面板：优化紧急性判断
  1. 如果任务有startDate和endDate，应该要显示任务的日期跨度
  2. 如果任务有startDate和endDate，判断紧急应该用endDate
     3.过期任务判断为紧急

## v1.8 /20251015

- 🐛单个任务消息提醒时间不受制全天事项通知，设置几点就几点通知
- 🎨全天事项通知启用任务提醒系统弹窗，也要在思源内部通知
- 🎨快速提醒控制台不警告`提醒项缺少必要属性`

## v1.7 / 20251012

- ✨ 项目看板优化 [#68](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/68)
- ✨打开项目面板默认显示全部项目

## v1.6 / 20251012

- ✨ 任务支持农历重复设置
- ✨ 任务日期识别支持农历日期，如农历七月十三
- ✨ feat(四象限看板): 添加任务看板状态筛选功能，只显示doing的任务
- ✨ feat(四象限看板): 支持设置任务doing和todo
- ✨ feat(项目看板): 项目看板的任务添加支持重复设置

  1. 项目看板的新建任务改为调用quickReminderDialog，模块化，减少重复代码
  2. 需要支持项目看板的新建任务的特殊显示：不显示项目设置，默认为当前项目，显示短期任务和长期任务选择

## v1.5 / 20251011

- 💄番茄钟独立窗口优化
  1.移除数据统计折叠按钮
  2. 继续和暂停按钮的间距需要自适应调大，以适应窗口，避免重叠
- 🐛 fix(番茄钟): 优化部分情况无法打开新窗口问题

## v1.4 / 20251011

- ✨ 番茄钟实现多窗口通信
- ✨ 任务管理面板：「今日已完成」刷新优化  [#53](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/53)
- ✨ 项目看板：把todo拆解为long term和short term [#56](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/56)
- 💄 style(任务标题输入框): 优化项目看板新增任务和任务面板新增子任务标题输入框样式，将任务标题输入框宽度设置为100%
- 💄 移动端支持打开四象限 #55
- 💄 移动端设置面板左边栏无显示 [#55](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/55)
- 🐛 番茄计时最小化异常 [#59](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/59)

## v1.3 / 20251003

- ✨番茄钟支持新窗口打开
- ✨番茄钟按钮样式优化

## v1.2.1 / 20251001

- 🐛父任务设置项目，现有的子任务也要设置同样项目[#50](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/50)
- ✨ 新建快速提醒绑定块优化：支持输入绑定块ID和新建文档
- ✨手机端支持查看项目看板

  - 参考openCalendarTab，新建openProjectKanbanTab函数
  - 替换所有文件使用openTab打开项目看板的代码
- ✨项目看板支持显示周期事件
- 🐛在任务看板新建任务，在修改弹窗设置绑定块id，在项目看板没有显示任务有绑定块

## v1.2 / 20251001

- 💄设置新增一个Tab，数据存放位置，告知数据存放在data/storage/petal/siyuan-plugin-task-note-management，并添加一个按钮，点击可以打开文件夹
- 💄弹窗提示优化

  - 番茄钟系统弹窗如果开启，不用显示思源笔记弹窗
  - 任务提醒系统弹窗如果开启，不用显示思源笔记消息弹窗
- 🐛番茄钟声音优化：尝试修复有时候随机微休息偶尔没声音的问题

## v1.1 / 20251001 日历视图显示优化

- 💄日历视图：非全天事件没有border，要与全天事件区别开
- 💄日历视图：绑定块样式优化

  - 有绑定块的事件，右上角带一个小的链接🔗图标
  - 移除未绑定块事项的颜色透明度差异。
- 💄日历视图: 优化已完成任务的文本颜色

  - 改为透明白色，提升在不同状态下的可读性
- 💄日历视图:  任务分类显示优化

  - 任务的分类之前是直接加到fc-event-title，现在把分类的emoji也参考链接图标，放在右上角，放在链接图标的左侧

## v1.0.0 / 20250930

- ✨ 任务管理面板刷新优化 [#42](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/42)

  - 完成的任务直接隐藏
  - 删除任务不用刷新全局，只移除当前任务DOM
  - 添加分类不用刷新全局，只更新当前任务DOM
  - 添加优先级不用刷新，只更新当前任务DOM
  - 把刷新移出更多菜单，在番茄钟按钮右侧
  - 拖拽排序不要刷新全局，只更新受影响的DOM排序
  - 新建子任务、批量粘贴子任务不刷新全局
- 💄任务管理面板样式优化：绑定块和非绑定块样式优化 [#43](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/43)

  - `reminder-item__title`如果没有绑定块，cursor不应该显示为pointer，也不应该有hover下划线样式
  - 如果绑定块是文档，不要显示所属文档名块链接，给`reminder-item__title`添加块链接
- ✨全局番茄管理器 [#45](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/45)

  - 日历面板、任务面板、项目看板、四象限面板打开同一个番茄钟，不再独立打开各自番茄钟
- ✨项目管理支持搜索 [#46](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/46)
- ✨“任务笔记管理”图标下标数字显示优化 [#31](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/31)

  - 考虑周期事件
- ✨增加快捷键配置 [#12](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/12)

  - 设置当前文档为任务
  - 设置当前块为任务
  - 设置项目管理
- ✨绑定块支持解析块引用格式 [#48](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/48)

## v0.9.0 / 20250920

- 🐛 fix(任务管理面板): quick project 的任务从任务面板上”打开项目看板“，提示”加载项目失败“ [#32](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/32)
- 🐛 fix(任务管理面板): 任务分类显示丢失
- ✨ feat(项目面板): 添加双击打开项目看板支持
- ✨ feat(项目面板): quick project support open project kanbanTab
- ✨ feat(批量提醒对话框): 添加批量设置项目功能
- 💄 style(日历视图): 日历视图中，已完成任务的颜色不变灰色，保持原有颜色 [#39](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/39)

## v0.8.0 / 20250919

- 日历视图新增任务摘要及复制功能 #34，感谢 @MoonBottle 贡献

## v0.7.8/20250829

- ✨任务管理面板：优化今日已完成和全部已完成的排序问题：默认按照完成时间降序来展示，不受排序方式影响
- ✨任务管理面板：支持分页展示，每页展示30个任务
- ✨任务管理面板：父任务默认折叠子任务展示
- ✨任务管理面板：任务右键菜单的新建子任务下面添加一个粘贴新建子任务
- ✨项目管理面板：添加项目进度条，进度条等于done/（todo+doing+done），如果todo、doing、done都是0，则进度为0%
- ✨项目看板：每个状态添加分页机制，每页最多30个任务
- ✨项目看板：任务右键菜单的新建子任务下面添加一个粘贴新建子任务
- ✨项目看板：删除父任务优化：考虑多级子任务

## v0.7.7 / 20250828

- 🐛 任务管理面板添加番茄钟计数显示功能

## v0.7.6 / 20250828

- ✨项目看板面板支持粘贴创建任务支持任务列表格式
- ✨项目管理面板的全部项目按项目状态进行分组（忽略已归档项目）

## v0.7.5 / 20250827

- ✨项目看板有子任务的可以支持显示进度条
- ✨项目看板新建任务应该放在最下面
- ✨项目看板绑定到块支持创建文档
- ✨项目看板：支持直接拖动任务到一个父任务的子任务上下，使其成为子任务，并插入到选择的位置，目前需要先设置为子任务，才能完成子任务的排序，太麻烦了
- ✨项目看板父任务右键菜单添加复制子任务为列表
- ✨项目管理面板显示当前项目有几个任务在doing，几个在todo，已完成多少个（只计算父任务个数）
- ✨有子任务的可以支持显示进度条
- ✨四象限面板参考任务管理面板，子任务完成也要显示出来，不隐藏
- ✨任务管理面板已完成的任务添加透明度
- ✨任务管理面板优化：完成任务不直接刷新面板，这会导致跳动，只更新当前任务和父任务显示
- ✨文档创建任务，标题是第一个块内容， 需要修复为文档标题

## v0.7.4 / 2025-08-24

- ✨ feat(i18n): 将“设置时间提醒”修改为“设置为任务”
- 🔥 移除块彩蛋的「添加到项目」按钮，直接用添加任务就可以设置项目了
- 🔥 移除文档面包屑添加到「查看提醒」按钮的创建

## v0.7.3 / 2025-08-24

- ✨任务管理面板完善

  - 支持父子任务显示

    - 父子任务显示规则

      - ✅ 如果父任务满足筛选（例如父任务是“今天”），所有子任务都会一起显示（并可折叠/展开）。
      - ✅ 如果是子任务满足筛选（例如某子任务是“今天”），则把它的所有祖先（父、祖父等）都显示出来（计算父任务不符合筛选条件如“今天”，也要显示），根据 parentId 获取所有祖先节点，最后把所有符合的子任务与祖先节点一起层级显示，

      <img alt="image" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/image-20250824102448-o8offcy.png" />
  - 任务右键菜单支持创建子任务
  - 支持显示所属项目，并支持点击项目名称打开项目管理面板
  - 任务管理面板顶栏添加新建任务、四象限按钮
- ✨项目管理面板完善

  - 项目管理面板顶栏添加番茄钟按钮
- ✨四象限面板优化

  - 每个象限的创建的任务需要根据哪个象限创建的，自动放在哪个象限
  - 四象限面板顶部添加一个新建任务按钮，创建任务不特别指定象限，让系统根据任务的优先级和日期自动分配象限：
- ✨项目管理看板优化

  - 粘贴列表创建任务支持多层级列表，自动创建父子任务

    <img alt="image" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/image-20250824102513-qa1z2tv.png" />
  - 看板支持拖拽设置父子任务和调整排序

    <img alt="image" src="https://assets.b3logfile.com/siyuan/1610205759005/assets/image-20250824102530-cwsjoe4.png" />
  - 父子任务完成优化：父任务完成，子任务自动完成

## v0.7.2 / 2025-08-23

- ✨任务添加优先级样式优化:添加颜色边框，与项目样式（只有左边框）区别
- ✨四象限:
  - 任务优先级支持快速设置任务优先级功能
  - 支持番茄钟
  - 支持显示子任务和折叠子任务
  - 支持绑定块
- ✨任务管理面板: 判断绑定块优化

## v0.7.1 / 2025-08-23

- ✨ 四象限排序优化
  - 支持项目排序
  - 支持任务手动排序
- ✨四象限条件设置按钮：在顶栏添加一个设置按钮，可以设置紧急和重要判断规则
  - 重要：默认≥中优先级
  - 紧急：默认为三天内，

## v0.7.0 / 2025-08-23

- ✨ 新增四象限面板
- ✨ 项目看板优化
  - 如果文档被创建为项目了，则文档面包屑添加一个iconProject按钮，点击可以打开项目管理看板
  - 项目看板的project-kanban-title支持点击跳转到项目笔记
- ✨ 优化日历视图
  - 支持按分类和优先级显示任务颜色，支持持久化
  - 日历面板任务支持打开项目管理看板

## v0.6.3 / 2025-08-23

- ✨ feat(项目管理看板): 添加任务倒计时显示功能
  - 只有开始日期：显示距离开始的天数（"X天后开始"）
  - 只有截止日期：显示距离截止的天数（"X天截止"）
  - 同时有开始和截止日期：
    - 开始前：显示距离开始的天数（"X天后开始"）
    - 开始后：显示距离截止的天数（"X天截止"）

## v0.6.2 / 2025-08-22

- ✨ feat(项目管理看板): 支持子任务
- ✨ feat(项目管理看板): 支持显示完成时间
- ✨ feat(项目管理看板):支持跨状态拖拽排序，任务从待办拖动进行中，可以直接进行排序，选择插入到哪个任务旁边
- ✨ feat(项目管理看板): 改进文档菜单的「设置为项目笔记」，改名为「项目管理」,如果文档已经是项目，则打开项目管理看板

## v0.6.1 / 2025-08-22

- ✨ feat(任务管理):块包含链接，添加到任务，在任务管理面板中会将链接一起展现出来 [#19](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/19)
- ✨ feat(项目管理):项目管理支持自定义项目状态 [#24](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/24)
- ✨ feat(项目管理): 添加将任务添加到项目的功能
  - 在菜单中添加“添加到项目”选项
  - 显示添加到项目对话框以选择项目
- 💄 style(项目面板): 调整归档项目的透明度样式
  - 修改归档项目的透明度为 0.5
  - 更新相关样式以确保一致性
- ✨ feat(项目面板): 优化项目标题和删除项目功能
  - 根据项目是否有块ID动态设置标题样式和点击事件
  - 移除翻译函数t()的使用，直接使用中文文本
  - 添加取消按钮的事件监听器以关闭对话框
- ✨ feat(提醒): 添加任务时间通知标记功能
  - 如果任务时间早于当前时间，则标记为已通知
  - 对于全天任务，比较当天的结束时间
- ✨ feat(项目管理看板): 按顺序分配任务排序值
  - 获取当前项目中所有任务的最大排序值
  - 在创建任务时根据最大排序值分配新的排序值

## v0.6.0 / 2025-08-22

- ✨ feat: 支持项目看板模式 [#22](https://github.com/Achuan-2/siyuan-plugin-task-note-management/issues/22)

## v0.5.6 / 2025-08-12

* 🐛 正计时不参与计数的bug

## v0.5.5 / 2025-08-02

- 💄 style(对话框): 移除对话框最大高度限制，避免高度小时，出现两个滚动条

## v0.5.4 / 2025-07-31

- 💄 style(日历视图): 添加当前时间指示线及样式
- 💄 style(日历视图): 如果是未绑定块的事项，右键菜单不应该出现复制块引用
- 💄 style(日历视图): 日历视图布满窗口，不超出导致出现滑条
- 💄 style(番茄钟): 优化标题字体样式，支持显示emoji

## v0.5.3 / 2025-07-30

- ✨ feat(日历视图): 快速提醒如果在月视图添加事项、以及在周、日视图添加全天事项，默认不设置具体时间
- 💄 style(快速提醒): 优化快速提醒对话框样式

## v0.5.2 / 2025-07-29

- ✨ feat(时间线): 添加月度和年度平均专注时间数据统计
  - 实现获取每月和每年平均专注时间的功能
  - 更新时间线图表以支持平均数据的显示
  - 优化图表渲染逻辑，增强可读性 \## v0.5.1 / 2025-07-29
- 日历视图，切换前后时间（比如周视图切换前后周）会导致事项重复

## v0.5.0 / 2025-07-29

- ✨ 日历视图支持番茄专注
- ✨ 支持番茄钟统计

## v0.4.9 / 2025-07-29

- ✨支持鸿蒙平台

## v0.4.8 / 2025-07-28

- ✨ 支持绑定块时创建文档
- 💄 style(样式): 修改日历视图今日背景颜色
- ♻️ refactor(日历视图): 添加滚动时间设置
- ♻️ refactor(日历视图): 修改初始视图为周视图

## v0.4.7 / 2025-07-27

- ♻️ 优化时间段的设置与显示
- ✨ 日历视图适配手机端打开
- ♻️ 任务管理面板排序逻辑改进

## v0.4.6 / 2025-07-27

- ✨ 日历视图支持点击直接创建事项，创建的事项支持绑定块
- ♻️ 任务日期和提醒时间合并为任务日期

## v0.4.5 / 2025-07-16

手机端适配

- ✨ 支持手机端的点击跳转功能
- 💄 style(对话框): 优化对话框的最大高度和宽度

## v0.4.3 / 2025-07-13

- ✨ 任务管理面板和项目管理面板支持悬浮预览块，方便悬浮记录笔记
- ✨ 自动识别日期，支持设置是否添加时自动识别

## v0.4.2 / 2025-07-04

- 🐛Fix: 番茄钟继承失效了，会重新开始计时

## v0.4.1 / 2025-06-24

- ✨ feat(番茄钟): 改进计时逻辑，尝试避免思源笔记放在后台导致的计时错误
- 💄 style(番茄钟): 调整样式，缩小番茄钟Dialog，添加窗口阴影，添加部分css变量

## v0.4.0 / 2025-06-22

- ✨ feat(ReminderPanel): 改进倒计时显示逻辑以支持过期事件
- ✨ feat(ProjectPanel): 添加项目开始和倒计时显示

## v0.3.9 / 2025-06-22

- ✨ 随机微休息系统通知的休息秒数根据设置来更改
- 🐛 番茄钟双击编辑时长后，统计时长有误

## v0.3.8 / 2025-06-21

- 🐛 fix(提醒对话框): 修复添加提醒时，无法获取标题内容的问题

## 0.3.7 / 2025-06-21

- ✨ feat(设置面板): 添加番茄钟使用提示
- ✨ feat(番茄钟):番茄钟支持全屏模式
- ✨ feat(番茄钟): 随机微休息系统通知功能支持关闭
- 🐛 Fix(提醒对话框): 列表块添加到提醒，只取第一层级的内容
- 💄 style(番茄钟): 优化番茄钟header样式，添加鼠标悬停时显示的效果

## v0.3.6 / 2025-06-20

- 🐛 fix(批量添加提醒): 修复批量添加块不显示在文档所有提醒

## v0.3.5 / 2025-06-20

- ✨ feat(番茄钟): 插件设置里的番茄钟添加一个选项，番茄结束之后，是否弹出系统弹窗
- 🎨 refactor(番茄钟): 取消番茄钟mini模式恢复正常窗口时折叠统计数据
- ✨ feat(打开块): 优化打开块功能，在多个组件中统一使用 openBlock 方法
- ✨ feat(notify): 任务提醒时显示系统弹窗通知，支持点击跳转到相关块
- ✨ feat(notify): 新增每日通知时间设置功能,支持设置每天几点后进行全天通知，默认每天8点，设置值（0-24）
- 🐛 fix(任务管理): 重复任务会错误计数

## v0.3.3 / 2025-06-19

- 🌐 i18n优化

## v0.3.2 / 2025-06-18

- ✨ feat(番茄钟): 番茄钟支持设置每日专注目标，并显示进度条

## v0.3.1 / 2025-06-18

- ✨ feat(番茄钟): 新增自动模式和长休息设置
  - 添加自动模式相关属性
  - 实现自动切换到工作和休息阶段
  - 增加长休息间隔设置
- ✨ feat(设置面板): 改进设置面板，实现设置项的分组和展示

## v0.3.0 / 2025-06-17

- ✨ feat(openBlock): 思源官方的插件API貌似有问题，打开标题块会错误聚焦无法退出，尝试解决这个问题
- 🐛 fix(UI): 有时Dock栏按钮不显示
  - 在布局准备就绪时才添加dock栏和顶栏按钮

## v0.2.9 / 2025-06-17

- 📝 完善项目赞赏说明

  如果喜欢我的插件，欢迎给GitHub仓库点star和金钱赞赏，这会激励我继续完善此插件和开发新插件。

  个人时间和精力有限，如果项目star和赞赏人数过少，我会考虑停止维护此插件，不再回复用户问题和需求。

## v0.2.8 / 2025-06-17

- ✨ feat(智能识别日期): 完善对“yyyymmdd 做事”格式的识别

## v0.2.7 / 2025-06-16

- ✨ feat(文档全部提醒面板): 添加右键菜单功能，支持删除提醒
- ✨ feat(文档全部提醒面板): 添加新建提醒功能
- 💄 style(文档全部提醒面板): 优化文档提醒项的悬停效果

## v0.2.6 / 2025-06-16

- ✨ feat(任务管理面板):优先级排序模式下添加拖拽排序功能
- ✨ feat(项目管理面板):优先级排序模式下添加拖拽排序功能
- ✨ feat(提醒面板): 改进跨天事件的完成状态判断，今日已完成的跨天事件会在“今日已完成”和“已完成”中显示

## v0.2.5 / 2025-06-16

- ✨ feat(提醒面板): 跨天的任务勾选今天已完成，顶栏徽章和停靠栏徽章显示的任务数量需要更新
- ✨ feat(日期智能解析): 支持YYYYMMDD格式智能解析
- ✨ feat(文档树右键检测): 添加文档树右键菜单进行批量设置文档提醒和项目笔记

## v0.2.4 / 2025-06-16

- ✨ feat(番茄钟): 添加休息时的背景音，与工作背景音区别

## v0.2.3 / 2025-06-16

- ✨ feat(提醒面板): 跨天事件支持今日已完成标记

## v0.2.2 / 2025-06-16

- ✨ feat(音频): 优化随机微休息的预加载和播放逻辑
- 💄style（项目管理）：项目管理不同优先级添加背景色

## v0.2.1 / 2025-06-15

- ✨ feat(番茄钟): 添加背景音量控制功能
  - 番茄钟新增音量控制按钮，对背景声音进行控制（不调节通知声音）
  - 插件设置支持设置背景音量
- ✨ feat(番茄钟): 添加随机微休息停止逻辑
  - 在正计时和倒计时模式完成时停止随机微休息
  - 更新模式切换按钮的标题提示

## v0.2.0 / 2025-06-15

- ✨ feat(番茄钟): 优化获取本周专注时间的逻辑
  - 修改周开始日期为周一
  - 使用本地日期格式替代ISO字符串

## v0.1.9 / 2025-06-15

- 番茄钟周专注时间从周一开始
- 新增：项目管理
- 新增：查看文档所有提醒
- 番茄钟添加随机微休息功能
- 更换番茄钟默认背景音，减少插件体积

## v0.1.8 / 2025-06-14

- ✨ feat(批量操作面板): 添加批量设置分类、优先级和日期功能
  - 实现批量操作面板的样式和交互
  - 添加分类、优先级和日期的批量设置功能
  - 支持智能日期识别功能
  - 优化块列表的显示和交互
- 💄style(日历视图)：今日高亮使用--b3-theme-primary-lightest，兼容黑色主题

## v0.1.7 / 2025-06-14

- 🐛Fix 番茄钟窗口的番茄计数完成后会重置，修改为不重置，番茄计数作为任务的总专注番茄数持续累计

## v0.1.5 / 2025-06-14

- 支持日期智能解析（暂不支持农历和重复事件）
  - 在添加提醒时，支持输入日期和时间，自动解析成正确的时间格式
  - 支持输入自然语言日期，如“明天”、“下周一”等
- 通知任务时弹出声音
- 修复通知全天事件将跨天事件认为是过期事件
- 修复设置时间后就立马通知的bug

## v0.1.4 / 2025-06-13

- 任务管理面板界面优化
  - 筛选添加
    - 今日已完成
    - 未来七天
  - 排序
    - 支持倒序和逆序
    - 按时间排序，会在时间排序的基础上按优先级排序
    - 去除按创建时间排序这个排序方式
    - 查看今日已完成和已完成的默认排序改进：优先按照时间来排序
- 番茄钟优化
  - 如果一个番茄钟正在运行，右键另一个事件进行番茄计时，如果确认替换，可以继承之前的番茄时间，继续计时
- 日历视图优化
  - 改进块事件在日历视图的显示，块事件的文档标题在日历视图里也要显示，显示在块事件标题的上方
  - 完成事项样式优化
- 改进完成事项的处理
  - 完成事项后，添加完成时间显示
  - 完成事项改为添加 ✅ 书签，并且给添加 custom-task-done 属性，设置值为当前日期 + 时间
  - 如果块是任务列表项，事项完成后会自动勾选，取消完成后会自动取消勾选

## v0.1.3 / 2025-06-12

- ✨ 默认设置番茄钟声音

## v0.1.2 / 2025-06-12

- ✅番茄钟优化
  - ✅番茄钟样式优化，圆环计时中间添加emoji图标，按钮默认鼠标悬浮才显示
  - ✅番茄钟添加mini模式，点击按钮可以切换
  - ✅打开番茄钟，显示的事件标题可以跳转到笔记
  - ✅如果已经有番茄钟，有一个窗口询问询问是否替换当前事件
  - ✅番茄钟默认放在右下角
- ✅事项提醒通知优化
  - ✅修改事项的时间，如果时间比当前时间晚，notified需要重新设置为false
  - ✅ 添加自定义通知对话框功能，这样可以持久化提醒
  - ✅一天开始（6点以后）会提醒一次今天的所有事件
- ✅添加提醒优化
  - ✅添加提醒时，自动选择分类和优先级
  - ✅优化设置提醒和修改提醒面版
  - ✅添加提醒默认为全天事件
- ✅任务管理面板界面优化
  - 优化管理面板分类展示，展示事件分类时还需要展示分类emoji
  - 面板右键支持复制块引
  - 打开块改用 api 打开 openTab，兼容浏览器端
- ✅块事件而非文档块需要显示所属文档的标题，在块事件名称上一行显示
- ✅日历视图支持鼠标悬浮显示事件详情

## v0.1.1 / 2025-06-11

- 文案优化

## v0.1.0 / 2025-06-11

- 添加提醒默认为全天事件

## v0.0.9 / 2025-06-11

- 文案优化

## v0.0.8 / 2025-06-11

- 明日提醒优化，跨天事件如果包含明天，也要显示

## v0.0.7 / 2025-06-11

- 改进过去七天提醒的展示逻辑
- 改进过期和跨天事件判断逻辑

## v0.0.6 / 2025-06-11

- ✨ feat(批量提醒): 美化批量提醒对话框样式和功能
  - 增加批量提醒对话框的样式
  - 调整对话框高度以适应内容
  - 优化批量提醒备注输入框样式

## v0.0.5 / 2025-06-11

- 在创建提醒时给对块添加⏰书签，在完成/删除提醒后检查该块是否还有未完成的提醒，如果没有则移除书签
- 现有提醒列表，如果事项已经完成，则透明度设置为0.5

## v0.0.4 / 2025-06-11

- 全部提醒的展示逻辑有点问题，和今日提醒效果一样？干脆改为过去七天提醒（包括今天）

## v0.0.3 / 2025-06-11

- 双击修改番茄时间
- 番茄钟正计时

## v0.0.1 / 2025-06-11 初始版本发布

实现功能

- **提醒设置**：支持为文档或块设置时间提醒，包含重复提醒功能。
- **分类管理**：为提醒添加分类，方便组织和筛选。
- **优先级设置**：支持高、中、低及无优先级设置。
- **番茄钟管理**：记录工作时长、休息时长及长休息时长，支持背景音设置。
- **日历视图**：提供直观的日历视图，方便查看和管理提醒。
- **批量设置提醒**：支持为多个块同时设置提醒。
- **徽章提醒**：在顶栏和停靠栏显示未完成提醒数量。
- **通知功能**：到达提醒时间时自动弹出通知。
