import * as React from "react";
import { AlertCircle, CheckCircle2, Download, ShieldCheck, Upload } from "lucide-react";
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

export function SettingsPage() {
  const settings = useSettings();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [exportStatus, setExportStatus] = React.useState<string | null>(null);
  const [importError, setImportError] = React.useState<string | null>(null);
  const [importSuccess, setImportSuccess] = React.useState<string | null>(null);
  const [pendingBackup, setPendingBackup] = React.useState<BackupPayload | null>(null);
  const [importMode, setImportMode] = React.useState<ImportMode>("merge");
  const [importing, setImporting] = React.useState(false);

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
            stored exclusively inside this browser&rsquo;s IndexedDB. Nothing is uploaded
            to any server or analytics service.
          </p>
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
