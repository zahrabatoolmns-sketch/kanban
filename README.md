# FlowBoard Pro | Executive Analytics

FlowBoard Pro is an advanced, enterprise-grade **Kanban Project Management Board** built with pure client-side technologies. It integrates standard agile workflows with high-level executive analytics dashboards to track productivity metrics, monitor bottlenecks, and manage task lifecycles in real-time.

---

##  Key Features

* **Dynamic Kanban Workflow**: Streamlined task pipelines moving across standard agile lifecycle phases (`To Do`, `In Progress`, `Done`) utilizing fluid Drag-and-Drop functionality.
* **Real-time Analytics Dashboard (Chart.js Integration)**:
    * *Sidebar Metrics*: Interactive graphical charts showing Time per Task and Task Priority Distribution (using Doughnut and Horizontal Bar charts).
    * *Advanced Panels*: Executive views featuring Velocity Tracking (Tasks Added vs. Completed), Burnup Progress charts, and a Cumulative Flow Diagram (CFD) for workflow trend visualization.
* **Active KPI Engine**: The management engine continuously evaluates project data models in real-time to render vital productivity indicators:
    * **Efficiency Rate**: Percentage of tasks completed before their specified due dates.
    * **Throughput / hr**: Rates of production indicating tasks completed per hour.
    * **Overdue Ratio**: Percentage of tasks currently delayed past deadline.
    * **Avg Cycle Time**: The speed at which tasks progress from active execution to full completion.
* **Operational Bottleneck Detection**: Built-in automated triggers track individual task intervals. If any task remains in the `In Progress` state for more than **5 minutes (300 seconds)**, a specialized visual layer triggers a process bottleneck alert.
* **Session Caching & Exports**: Complete structural stability with automatic persistent synchronization via `localStorage`. Includes data transport utility to instantly download complete logs as a compiled **CSV document**.
* **Premium Visual Framework**: Modern dark/light theme switching layers, fully dynamic custom UI panels (Modals, Custom Toast Alerts, Priority Badges, Query Search, and Filtering).

---

##  Architecture & Core Components

The system architecture is engineered around high performance, clean modular scoping, and absolute reliance on modern browser native behaviors, carrying zero external dependencies except the Chart.js CDN.

### 1. Presentation Structure (`index.html`)
* **Multi-Zone Analytics Layout**: Segregates operational controls inside a collapsable sidebar menu containing key KPI widgets and micro-chart layout tabs.
* **Top Bar Actions**: House query parameters for title-based search filters, active task sorting dropdowns, and instantaneous theme toggling.
* **Kanban Board Core**: Formulates the column matrix architecture equipped with native drop listeners and automated empty states fallback placeholders.

### 2. Logic Controller (`script.js`)
* **State Management Engine**: Tracks systemic tasks utilizing an atomic dataset object structural mapping schema containing keys for `id`, `title`, `description`, `priority`, `status`, `timeSpent`, `createdAt`, `completedAt`, and `cycleStart`.
* **Interval Chronometry**: Leverages synchronized `setInterval` polling loops to continuously tick runtime task clocks and feed real-time visual variables without blocking the main event thread.
* **CSV Stringifier**: Maps active data attributes to delimited string templates to assemble structural download blocks natively in browser windows.

### 3. Layout Stylesheets (`style.css`)
* **CSS Design Tokens Matrix**: Built using localized CSS Custom Variables (`--bg-main`, `--bg-surface`, `--teal`, `--crimson`) providing structural color theory consistency and micro-interactions.
* **Fluid Responsive Media Breakpoints**: 
    * **Tablets (≤880px)**: Sidebar morphs into an absolute-positioned sliding canvas overlay handled with dynamic class translations.
    * **Mobile Screens (≤640px / ≤400px)**: The horizontal KPI strip compacts into an axis-scrollable container, scaling fonts and form elements cleanly to prevent content clipping or UI breaks.

---

##  Installation & Deployment

Since the platform relies entirely on vanilla web capabilities, setup requires no compilation or package overhead.

1. Clone or download the source code files (`index.html`, `script.js`, `style.css`) into a single directory.
2. Verify all files remain in the exact same level of the folder path to ensure proper asset linking.
3. Simply execute (`double-click`) the `index.html` file to instantly run the application within any modern web browser (Chrome, Edge, Safari, Firefox).

---

##  Analytics Interpretation Guide

* **CFD Diagram Band Expansion**: If the vertical area of the "In Progress" color band widens significantly, it indicates systemic queue bottlenecks-tasks are arriving faster than they can be cleared.
* **Burnup Line Convergence**: In a healthy project timeline, the "Total Done" curve should smoothly converge toward the "Total Added" boundary line, representing complete operational target matching.
