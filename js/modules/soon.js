/**
 * modules/soon.js
 *
 * Soon has two roles:
 *  1. Its own fast "due in X" creation flow (type: 'soon').
 *  2. A read-only view of ANY item (Upcoming, Routine, Waiting, Task with
 *     a deadline) that has come within the Soon window (Settings, 24h
 *     by default) of its due time - these
 *     are never copied, just filtered in from OrbitItems.getSoonItems().
 *
 * It also remembers names typed here (with the duration used) as
 * suggestions - see js/data/suggestions.js - so "washing machine" can
 * autocomplete and refill "1h 14m" next time.
 */

const OrbitSoonModule = (() => {
  // How long a Soon task was set for: its due time minus when it was
  // created (that is exactly what the add form did). Works for tasks made
  // before the Repeat button existed, so nothing needs to be stored. If
  // that ever gives nothing sensible, the last duration remembered for
  // that name is used.
  function durationMinutesOf(item) {
    const minutes = Math.round((item.dueAt - item.createdAt) / 60000);
    if (minutes >= 1) return minutes;
    const remembered = OrbitSuggestions.getAll("soon").find(
      (s) => s.name.toLowerCase() === item.name.toLowerCase()
    );
    return remembered && remembered.durationMinutes >= 1 ? remembered.durationMinutes : null;
  }

  // Repeat = finish this task and start the same one again, from now, for
  // the same length of time. It is the tick plus a new task in one tap
  // (batches of washing: finish one, start the next). The old reminder is
  // cancelled, so only the new one will notify. A second tap on a row that
  // has already been repeated does nothing.
  function repeatItem(itemId) {
    const current = OrbitItems.get(itemId);
    if (!current || current.completed || current.type !== "soon") return;

    const minutes = durationMinutesOf(current);
    if (!minutes) return;

    OrbitReminders.cancelItem(current.id);
    OrbitItems.complete(current.id);

    const next = OrbitItems.create({
      type: "soon",
      name: current.name,
      dueAt: Date.now() + minutes * 60 * 1000,
      hasTime: true,
    });
    OrbitReminders.scheduleItem(next);

    OrbitUI.showToast(`${current.name} restarted \u00b7 ${OrbitUtils.formatMinutesDuration(minutes)}`);
    OrbitRouter.renderCurrent();
  }

  function render(root, header) {
    OrbitUI.renderModuleHeader(header, "Soon", openAddForm, openSuggestionsModal);

    const items = OrbitItems.getSoonItems();
    const list = document.createElement("div");
    list.className = "item-list";

    if (items.length === 0) {
      const windowText = OrbitPrefs.describeHours(OrbitPrefs.getSoonWindowHours());
      list.appendChild(OrbitUI.buildEmptyHint(`Nothing due in the next ${windowText}.`));
    } else {
      items.forEach((item) => {
        const isRoutine = item.type === "routine";
        const remaining = item.dueAt - Date.now();
        const row = OrbitUI.buildItemRow({
          name: item.name,
          subtext:
            OrbitUtils.formatRelativeDuration(remaining) + (isRoutine ? " \u00b7 Routine" : ""),
          description: isRoutine ? undefined : item.description,
          completed: false,
          // A routine occurrence is completed like any task (the routine
          // then moves to its next occurrence); the index makes a repeated
          // tap harmless. Its other actions - skip, snooze - are one tap
          // away on the routine's own screen.
          onToggle: () => {
            if (isRoutine) {
              OrbitRoutines.complete(item.id, item.k);
            } else {
              OrbitReminders.cancelItem(item.id);
              OrbitItems.complete(item.id);
            }
            OrbitRouter.renderCurrent();
          },
          // Only tasks made in Soon have a length to restart.
          onRepeat: item.type === "soon" ? () => repeatItem(item.id) : undefined,
          // Deleting from here would delete the whole routine, so routine
          // occurrences don't offer it.
          onDelete: isRoutine
            ? undefined
            : () => {
                OrbitReminders.cancelItem(item.id);
                OrbitItems.remove(item.id);
                OrbitRouter.renderCurrent();
              },
        });
        if (isRoutine) OrbitRoutinesModule.linkRow(row, item.id);
        list.appendChild(row);
      });
    }

    root.appendChild(list);
  }

  function openSuggestionsModal() {
    const wrap = document.createElement("div");
    wrap.className = "item-list";

    const suggestions = OrbitSuggestions.sortedAll("soon");
    if (suggestions.length === 0) {
      wrap.appendChild(OrbitUI.buildEmptyHint("No previously used tasks yet."));
    } else {
      suggestions.forEach((s) => {
        const row = OrbitUI.buildItemRow({
          name: s.name,
          subtext:
            typeof s.durationMinutes === "number"
              ? `Usually ${OrbitUtils.formatMinutesDuration(s.durationMinutes)}`
              : undefined,
          onDelete: () => {
            OrbitSuggestions.remove("soon", s.name);
            openSuggestionsModal();
          },
        });
        wrap.appendChild(row);
      });
    }

    OrbitUI.openModal("Previously used", wrap);
  }

  function openAddForm() {
    const form = document.createElement("form");
    form.className = "form";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.required = true;
    nameInput.maxLength = 80;

    const durationInput = document.createElement("input");
    durationInput.type = "time";
    durationInput.value = "00:00";
    durationInput.required = true;

    const nameField = OrbitUI.buildField("Task name", nameInput);
    form.appendChild(nameField);

    OrbitUI.wireAutocomplete(
      nameInput,
      (query) => OrbitSuggestions.search("soon", query),
      (match) => {
        nameInput.value = match.name;
        if (typeof match.durationMinutes === "number") {
          const hours = Math.floor(match.durationMinutes / 60);
          const minutes = match.durationMinutes % 60;
          durationInput.value = `${OrbitUtils.pad(hours)}:${OrbitUtils.pad(minutes)}`;
        }
      }
    );

    const presetRow = document.createElement("div");
    presetRow.className = "preset-row";
    [
      ["15m", 0, 15],
      ["30m", 0, 30],
      ["1h", 1, 0],
      ["2h", 2, 0],
    ].forEach(([label, h, m]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-btn";
      btn.textContent = label;
      btn.addEventListener("click", () => {
        durationInput.value = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
      });
      presetRow.appendChild(btn);
    });

    const error = document.createElement("p");
    error.className = "form-error";
    error.hidden = true;

    const actions = document.createElement("div");
    actions.className = "modal-actions";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn-secondary";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", OrbitUI.closeModal);
    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "btn btn-primary";
    saveBtn.textContent = "Save";
    actions.appendChild(cancelBtn);
    actions.appendChild(saveBtn);

    form.appendChild(presetRow);
    form.appendChild(OrbitUI.buildField("Duration", durationInput));
    form.appendChild(error);
    form.appendChild(actions);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = nameInput.value.trim();
      const [hours, minutes] = durationInput.value.split(":").map((n) => parseInt(n, 10) || 0);

      if (!name) {
        error.textContent = "Please enter a task name.";
        error.hidden = false;
        return;
      }
      if (hours === 0 && minutes === 0) {
        error.textContent = "Please set a duration greater than zero.";
        error.hidden = false;
        return;
      }

      const totalMinutes = hours * 60 + minutes;
      const dueAt = Date.now() + totalMinutes * 60 * 1000;
      const item = OrbitItems.create({ type: "soon", name, dueAt, hasTime: true });
      OrbitReminders.scheduleItem(item);
      OrbitSuggestions.upsertSoon(name, totalMinutes);

      OrbitUI.closeModal();
      OrbitRouter.renderCurrent();
    });

    OrbitUI.openModal("Add task", form);
    nameInput.focus();
  }

  return { render };
})();

OrbitRouter.register("soon", OrbitSoonModule.render);
