import * as React from "react";
import { AlertCircle, Bell, CheckCircle2, Download, ShieldCheck, Upload } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/form";
import { useSettings } from "@/app/useAppData";
import { updateUserSettings } from "@/db/repositories";
import { downloadBackupJson } from "@/lib/export/exportBackup";
import {
  importBackupPayload,
  parseBackupJson,
  type ImportMode,
} from "@/lib/import/importBackup";
import type { BackupPayload } from "@/lib/validation/schemas";
import type { ThemeMode, WeightUnit } from "@/db/schema";
import { CATALOGUE_META } from "@/data/exercise-catalogue";
import {
  requestNotificationPermission,
  triggerRestCompleteAlerts,
  unlockRestAudio,
} from "@/features/workouts/restAlerts";

export function SettingsPage() {
  const settings = useSettings();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [exportStatus, setExportStatus] = React.useState<string | null>(null);
  const [importError, setImportError] = React.useState<string | null>(null);
  const [importSuccess, setImportSuccess] = React.useState<string | null>(null);
  const [pendingBackup, setPendingBackup] = React.useState<BackupPayload | null>(null);
  const [importMode, setImportMode] = React.useState<ImportMode>("merge");
  const [importing, setImporting] = React.useState(false);
  const [notifStatus, setNotifStatus] = React.useState<string | null>(null);
  const [storagePersisted, setStoragePersisted] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.storage?.persisted) {
      navigator.storage
        .persisted()
        .then((val) => setStoragePersisted(val))
        .catch(() => setStoragePersisted(null));
    }
  }, []);

  const handleToggleNotifications = async (checked: boolean) => {
    setNotifStatus(null);
    if (!checked) {
      await updateUserSettings({ restNotificationsEnabled: false });
      return;
    }
    const perm = await requestNotificationPermission();
    if (perm === "granted") {
      await updateUserSettings({ restNotificationsEnabled: true });
      setNotifStatus("Notifications enabled.");
    } else if (perm === "unsupported") {
      await updateUserSettings({ restNotificationsEnabled: false });
      setNotifStatus("Notifications are not supported in this browser.");
    } else {
      await updateUserSettings({ restNotificationsEnabled: false });
      setNotifStatus("Notification permission was denied in browser settings.");
    }
  };

  const handleExport = async () => {
    setExportStatus(null);
    await downloadBackupJson();
    setExportStatus("Backup JSON downloaded.");
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    setImportSuccess(null);
    setPendingBackup(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      if (!parsed.ok || !parsed.payload) {
        setImportError(parsed.error ?? "Could not parse backup file.");
        return;
      }
      setPendingBackup(parsed.payload);
    } catch {
      setImportError("Could not read the selected file.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingBackup) return;
    if (
      importMode === "replace" &&
      !window.confirm(
        "Replace all local workouts, routines, and custom exercises with this backup?"
      )
    ) {
      return;
    }
    setImporting(true);
    setImportError(null);
    try {
      const summary = await importBackupPayload(pendingBackup, importMode);
      setImportSuccess(
        `Imported ${summary.workouts} workouts, ${summary.routines} routines, ${summary.customExercises} custom exercises (${summary.workoutSets} sets).`
      );
      setPendingBackup(null);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings & Backup</h1>
        <p className="text-sm text-muted-foreground">
          Preferences and local data management.
        </p>
      </div>

      {/* Preferences */}
      <Card>
        <CardHeader>
          <CardTitle>Preferences</CardTitle>
          <CardDescription>Saved immediately to IndexedDB.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="set-unit">Default weight unit</Label>
              <Select
                id="set-unit"
                value={settings.weightUnit}
                onChange={(e) =>
                  updateUserSettings({ weightUnit: e.target.value as WeightUnit })
                }
              >
                <option value="kg">Kilograms (kg)</option>
                <option value="lb">Pounds (lb)</option>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Weights are stored in kg internally. You can toggle kg / lb per exercise
                inside Workouts, History, and Analytics.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="set-theme">Appearance</Label>
              <Select
                id="set-theme"
                value={settings.theme}
                onChange={(e) =>
                  updateUserSettings({ theme: e.target.value as ThemeMode })
                }
              >
                <option value="system">System default</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="set-rest">Default rest timer (seconds)</Label>
              <Input
                id="set-rest"
                type="number"
                min={0}
                max={1200}
                step={15}
                value={settings.defaultRestSeconds}
                onChange={(e) =>
                  updateUserSettings({
                    defaultRestSeconds: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="set-inc">
                Default increment ({settings.weightUnit})
              </Label>
              <Input
                id="set-inc"
                type="number"
                min={0.25}
                max={50}
                step={0.25}
                value={settings.defaultWeightIncrementKg}
                onChange={(e) =>
                  updateUserSettings({
                    defaultWeightIncrementKg: Math.max(
                      0.25,
                      Number(e.target.value) || 0.25
                    ),
                  })
                }
                className="tabular-nums"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-sm">
            <input
              type="checkbox"
              checked={settings.showExerciseImages}
              onChange={(e) =>
                updateUserSettings({ showExerciseImages: e.target.checked })
              }
              className="h-4 w-4 rounded accent-primary"
            />
            <span>Show RepDB exercise illustrations when online</span>
          </label>

          <div className="space-y-2.5 border-t pt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm font-medium">
                <Bell className="h-4 w-4 text-primary" />
                Rest timer alerts
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  unlockRestAudio();
                  triggerRestCompleteAlerts({
                    sound: settings.restSoundEnabled ?? true,
                    vibration: settings.restVibrationEnabled ?? true,
                    notifications: settings.restNotificationsEnabled ?? false,
                  });
                }}
              >
                Test alert
              </Button>
            </div>

            <div className="space-y-2 text-sm">
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={settings.restSoundEnabled ?? true}
                  onChange={(e) =>
                    updateUserSettings({ restSoundEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-primary"
                />
                <span>Play chime sound when rest finishes</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={settings.restVibrationEnabled ?? true}
                  onChange={(e) =>
                    updateUserSettings({ restVibrationEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-primary"
                />
                <span>Vibrate when rest finishes (Android Chrome; ignored on iOS)</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={settings.restNotificationsEnabled ?? false}
                  onChange={(e) => handleToggleNotifications(e.target.checked)}
                  className="h-4 w-4 rounded accent-primary"
                />
                <span>Show browser notification when rest finishes</span>
              </label>
            </div>

            {notifStatus && (
              <p className="text-xs text-muted-foreground">{notifStatus}</p>
            )}
            <p className="text-[11px] text-muted-foreground">
              The countdown uses exact timestamps so switching apps won&rsquo;t cause
              drift. Mobile battery savers may still delay alerts while the screen is
              locked.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Backup & Restore */}
      <Card>
        <CardHeader>
          <CardTitle>Backup & Restore</CardTitle>
          <CardDescription>
            Export or import your personal workout data as versioned JSON.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={handleExport}>
              <Download className="h-4 w-4" />
              Export JSON Backup
            </Button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
            <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-4 w-4" />
              Import JSON Backup
            </Button>
          </div>

          {exportStatus && (
            <div className="flex items-center gap-2 text-xs text-success">
              <CheckCircle2 className="h-4 w-4" />
              {exportStatus}
            </div>
          )}

          {importError && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{importError}</span>
            </div>
          )}

          {importSuccess && (
            <div className="flex items-start gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-xs text-success">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{importSuccess}</span>
            </div>
          )}

          {pendingBackup && (
            <div className="space-y-3 rounded-xl border bg-muted/40 p-4">
              <div className="text-sm font-semibold">Ready to import backup</div>
              <div className="text-xs text-muted-foreground space-y-1 tabular-nums">
                <div>
                  Version {pendingBackup.backupVersion} · Exported{" "}
                  {new Date(pendingBackup.exportedAt).toLocaleString()}
                </div>
                <div>
                  Contains {pendingBackup.data.workouts.length} workouts,{" "}
                  {pendingBackup.data.workoutSets.length} sets,{" "}
                  {pendingBackup.data.routines.length} routines,{" "}
                  {pendingBackup.data.customExercises.length} custom exercises.
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="import-mode">Import mode</Label>
                <Select
                  id="import-mode"
                  value={importMode}
                  onChange={(e) => setImportMode(e.target.value as ImportMode)}
                >
                  <option value="merge">Merge (keep existing, update matching IDs)</option>
                  <option value="replace">Replace (clear existing data first)</option>
                </Select>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={handleConfirmImport}
                  disabled={importing}
                  variant={importMode === "replace" ? "destructive" : "default"}
                >
                  {importing ? "Importing..." : "Confirm Import"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setPendingBackup(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Privacy & Attribution */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4.5 w-4.5 text-success" />
            Privacy & Credits
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            All personal workout logs, routines, custom exercises, and preferences are
            stored exclusively inside this browser&rsquo;s IndexedDB and are never
            uploaded. The hosted site sends anonymous page-view counts only via Google
            Analytics (no exercise names, weights, reps, or notes).
          </p>
          {storagePersisted !== null && (
            <p className="text-xs">
              Persistent storage:{" "}
              <span className="font-medium text-foreground">
                {storagePersisted ? "Granted" : "Standard (best-effort)"}
              </span>{" "}
              — still export JSON backups periodically.
            </p>
          )}
          <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
            <div className="font-medium text-foreground">
              Exercise data by{" "}
              <a
                href="https://repdb.co"
                target="_blank"
                rel="noreferrer nofollow"
                className="underline hover:text-primary"
              >
                RepDB (repdb.co)
              </a>
            </div>
            <div>
              Catalogue: {CATALOGUE_META.catalogueVersion} ({CATALOGUE_META.count}{" "}
              exercises, schema v{CATALOGUE_META.schemaVersion}, {CATALOGUE_META.license}
              )
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
