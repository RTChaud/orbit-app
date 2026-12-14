/**
 * modules/calendar.js
 *
 * Read-only for now - no direct creation here. Every dated item (any
 * type) is pulled straight from OrbitItems for the current week; nothing
 * is duplicated into a separate calendar record. An item with an end date
 * is listed on every day it covers.
 */

const OrbitCalendarModule = (() => {
  const DAY_MS = 24 * 60 * 60 * 1000;

  function render(root, header) {
    OrbitUI.renderModuleHeader(header, "Calendar", null);

    const today = OrbitUtils.startOfDay(Date.now());
    // Week starts on the most recent Sunday. Days are built from calendar
    // dates (not by adding 24h), so a clock change can't shift a day.
    const todayDate = new Date(today);
    const weekStartDate = new Date(
      todayDate.getFullYear(),
      todayDate.getMonth(),
      todayDate.getDate() - todayDate.getDay()
    );

    const container = document.createElement("div");
    container.className = "calendar-week";

    for (let i = 0; i < 7; i++) {
      const dayStart = new Date(
        weekStartDate.getFullYear(),
        weekStartDate.getMonth(),
        weekStartDate.getDate() + i
      ).getTime();
      const dayEnd = new Date(
        weekStartDate.getFullYear(),
        weekStartDate.getMonth(),
        weekStartDate.getDate() + i + 1
      ).getTime();
      const items = OrbitItems.getItemsInRange(dayStart, dayEnd);

      const dayBlock = document.createElement("div");
      dayBlock.className = "calendar-day" + (dayStart === today ? " is-today" : "");

      const dayHeader = document.createElement("p");
      dayHeader.className = "calendar-day-header";
      dayHeader.textContent = OrbitUtils.formatDayHeader(dayStart);
      dayBlock.appendChild(dayHeader);

      if (items.length === 0) {
        const none = document.createElement("p");
        none.className = "calendar-day-empty";
        none.textContent = "No items";
        dayBlock.appendChild(none);
      } else {
        items.forEach((item) => {
          const row = document.createElement("p");
          row.className = "calendar-item";
          const span = OrbitUtils.daySpan(item);
          const startsToday = OrbitUtils.startOfDay(item.dueAt) === dayStart;
          // The time belongs to the day it starts; the other days of a
          // multi-day item just say which day of it this is.
          const time = item.hasTime && startsToday ? `${OrbitUtils.formatTime(item.dueAt)} ` : "";
          let text = `${time}${item.name}`;
          if (span > 1) {
            const dayNumber = OrbitUtils.daysBetween(item.dueAt, dayStart) + 1;
            text += ` (day ${dayNumber} of ${span})`;
            row.classList.add("is-multiday");
          }
          row.textContent = text;
          dayBlock.appendChild(row);
        });
      }

      container.appendChild(dayBlock);
    }

    root.appendChild(container);
  }

  return { render };
})();

OrbitRouter.register("calendar", OrbitCalendarModule.render);
