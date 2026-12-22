import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { getSettings, setSetting, Settings } from "./store";
import { checkForUpdate, installUpdate } from "./updater";
import { getVersion } from "@tauri-apps/api/app";
import { emit } from "@tauri-apps/api/event";
import { GLASS_CHANGED_EVENT } from "./glass";

export async function renderSettings(
  root: HTMLElement,
  onDualDateChange: (show: boolean) => void,
): Promise<void> {
  const settings = await getSettings();

  root.innerHTML = `
    <section class="card">
      <h2 class="card-title">Settings</h2>
      <label class="setting-row">
        <span>Show Nepali (BS) date</span>
        <input type="checkbox" id="set-dual-date" />
      </label>
      <label class="setting-row">
        <span>Launch NePad on startup</span>
        <input type="checkbox" id="set-autostart" />
      </label>
      <div class="setting-hint">Hotkey: <kbd>Win</kbd> + <kbd>\\</kbd></div>
      <div class="setting-hint">Esc: hide &nbsp;|&nbsp; Ctrl+1/2/3: tabs &nbsp;|&nbsp; Ctrl+comma: settings</div>
      <label class="setting-row">
        <span>Show edge strip (drag to reposition)</span>
        <input type="checkbox" id="set-edge-strip" />
      </label>
      <div class="setting-hint">
        Off by default. A small glowing line you can drag anywhere along a screen edge,
        click it to open NePad.
      </div>
    </section>

    <section class="card">
      <h2 class="card-title">Glass</h2>
      <div class="glass-seg" id="set-glass" role="radiogroup" aria-label="Glass strength">
        <button type="button" class="glass-seg-btn" data-strength="clear" role="radio">Clear</button>
        <button type="button" class="glass-seg-btn" data-strength="balanced" role="radio">Balanced</button>
        <button type="button" class="glass-seg-btn" data-strength="frosted" role="radio">Frosted</button>
      </div>
      <div class="setting-hint">
        Clear shows more of what is behind the panel, Frosted (default) is closest to solid. Colours
        follow your Windows light/dark mode and accent colour.
      </div>
    </section>

    <section class="card">
      <h2 class="card-title">Updates</h2>
      <label class="setting-row">
        <span>Automatically check for updates on launch</span>
        <input type="checkbox" id="set-auto-update" />
      </label>
      <button type="button" id="set-check-update" class="conv-go-btn">Check for Updates</button>
      <div id="set-update-status" class="setting-hint"></div>
    </section>

    <section class="card">
      <p class="disclaimer-text">
        NePad is for educational purposes only. It is not affiliated with the
        Inland Revenue Department or any government body. Use it at your own
        risk and always verify the results.
      </p>
      <p class="disclaimer-text">
        NePad operates independently of official IRD systems and APIs.
        Running locally on your desktop, it mirrors manual actions you could
        take in a browser on the IRD website, with read-only behavior that
        never files, alters, or removes records.
      </p>
    </section>

    <section class="card danger-zone">
      <h2 class="card-title">Danger Zone</h2>
      <button type="button" id="set-uninstall-open" class="danger-btn">
        Erase All Data &amp; Uninstall NePad
      </button>
      <div id="set-uninstall-confirm" class="uninstall-confirm hidden">
        <p class="danger-hint">
          This permanently deletes every task, journal entry, note, and reminder, then
          uninstalls NePad. This cannot be undone. Type <strong>DELETE</strong> to confirm.
        </p>
        <input type="text" id="set-uninstall-input" class="uninstall-input" autocomplete="off" />
        <div class="uninstall-actions">
          <button type="button" id="set-uninstall-cancel" class="conv-go-btn">Cancel</button>
          <button type="button" id="set-uninstall-confirm-btn" class="danger-btn" disabled>
            Confirm
          </button>
        </div>
        <div id="set-uninstall-status" class="uninstall-status"></div>
      </div>
    </section>
  `;

  const dualDate = root.querySelector<HTMLInputElement>("#set-dual-date")!;
  const autostart = root.querySelector<HTMLInputElement>("#set-autostart")!;
  const edgeStrip = root.querySelector<HTMLInputElement>("#set-edge-strip")!;

  dualDate.checked = settings.showDualDate;
  autostart.checked = settings.autostart;
  edgeStrip.checked = settings.edgeStripEnabled;

  dualDate.addEventListener("change", async () => {
    await setSetting("showDualDate", dualDate.checked);
    onDualDateChange(dualDate.checked);
  });

  autostart.addEventListener("change", async () => {
    const value = autostart.checked;
    try {
      await invoke("set_autostart", { enabled: value });
      await setSetting("autostart", value);
    } catch {
      autostart.checked = !value;
    }
  });

  edgeStrip.addEventListener("change", async () => {
    await setSetting("edgeStripEnabled", edgeStrip.checked);
    await invoke("set_window_visible", { label: "edge-strip", visible: edgeStrip.checked });
  });

  const glassBtns = root.querySelectorAll<HTMLButtonElement>(".glass-seg-btn");
  const markGlass = (value: string) =>
    glassBtns.forEach((b) => {
      const on = b.dataset.strength === value;
      b.classList.toggle("active", on);
      b.setAttribute("aria-checked", String(on));
    });
  markGlass(settings.glassStrength);
  glassBtns.forEach((b) =>
    b.addEventListener("click", async () => {
      const value = b.dataset.strength as Settings["glassStrength"];
      markGlass(value);
      await setSetting("glassStrength", value);
      await emit(GLASS_CHANGED_EVENT);
    }),
  );

  const autoUpdate = root.querySelector<HTMLInputElement>("#set-auto-update")!;
  const checkUpdateBtn = root.querySelector<HTMLButtonElement>("#set-check-update")!;
  const updateStatus = root.querySelector<HTMLElement>("#set-update-status")!;

  autoUpdate.checked = settings.autoUpdateCheck;
  autoUpdate.addEventListener("change", async () => {
    await setSetting("autoUpdateCheck", autoUpdate.checked);
  });

  checkUpdateBtn.addEventListener("click", async () => {
    checkUpdateBtn.disabled = true;
    const currentVersion = await getVersion();
    updateStatus.textContent = `Checking for updates… (current version ${currentVersion})`;
    const update = await checkForUpdate();
    if (!update) {
      updateStatus.textContent = `You're up to date (v${currentVersion}).`;
      checkUpdateBtn.disabled = false;
      return;
    }
    const wantsUpdate = await ask(`Update v${update.version} is available. Download and install now?`, {
      title: "NePad Update",
      kind: "info",
    });
    if (!wantsUpdate) {
      updateStatus.textContent = `Update v${update.version} available. Not installed.`;
      checkUpdateBtn.disabled = false;
      return;
    }
    updateStatus.textContent = `Update found: v${update.version}. Downloading…`;
    try {
      await installUpdate(update);
    } catch (e) {
      updateStatus.textContent = `Update failed: ${String(e)}`;
      checkUpdateBtn.disabled = false;
    }
  });

  const openBtn = root.querySelector<HTMLButtonElement>("#set-uninstall-open")!;
  const confirmPanel = root.querySelector<HTMLElement>("#set-uninstall-confirm")!;
  const confirmInput = root.querySelector<HTMLInputElement>("#set-uninstall-input")!;
  const cancelBtn = root.querySelector<HTMLButtonElement>("#set-uninstall-cancel")!;
  const confirmBtn = root.querySelector<HTMLButtonElement>("#set-uninstall-confirm-btn")!;
  const status = root.querySelector<HTMLElement>("#set-uninstall-status")!;

  openBtn.addEventListener("click", () => {
    confirmPanel.classList.remove("hidden");
    openBtn.classList.add("hidden");
    confirmInput.value = "";
    confirmInput.focus();
  });

  cancelBtn.addEventListener("click", () => {
    confirmPanel.classList.add("hidden");
    openBtn.classList.remove("hidden");
    status.textContent = "";
  });

  confirmInput.addEventListener("input", () => {
    confirmBtn.disabled = confirmInput.value !== "DELETE";
  });

  confirmBtn.addEventListener("click", async () => {
    confirmBtn.disabled = true;
    cancelBtn.disabled = true;
    confirmInput.disabled = true;
    status.textContent = "Erasing data and uninstalling…";

    try {
      const outcome = await invoke<{ data_cleared: boolean; uninstaller_launched: boolean }>(
        "erase_data_and_uninstall",
        { confirm: confirmInput.value },
      );
      if (outcome.uninstaller_launched) {
        status.textContent = "Data erased. Launching uninstaller. NePad will now close.";
      } else if (outcome.data_cleared) {
        status.textContent =
          "All data erased. No registered uninstaller was found (this build isn't " +
          "installed via the NSIS installer). Delete the app folder manually to finish.";
        window.setTimeout(() => window.location.reload(), 2500);
      } else {
        status.textContent = "Could not erase data. Nothing was changed.";
        confirmBtn.disabled = false;
        cancelBtn.disabled = false;
        confirmInput.disabled = false;
      }
    } catch (e) {
      status.textContent = `Failed: ${String(e)}`;
      confirmBtn.disabled = false;
      cancelBtn.disabled = false;
      confirmInput.disabled = false;
    }
  });
}

export async function getStartupSettings(): Promise<Settings> {
  return getSettings();
}
