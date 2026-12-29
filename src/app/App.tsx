import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./Layout";
import { ThemeProvider } from "./ThemeProvider";
import { RouteAnalytics } from "./RouteAnalytics";
import { PwaUpdatePrompt } from "@/components/PwaUpdatePrompt";
import { DashboardPage } from "@/pages/Dashboard/DashboardPage";
import { ExercisesPage } from "@/pages/Exercises/ExercisesPage";
import { RoutinesPage } from "@/pages/Routines/RoutinesPage";
import { WorkoutPage } from "@/pages/Workout/WorkoutPage";
import { HistoryPage } from "@/pages/History/HistoryPage";
import { AnalyticsPage } from "@/pages/Analytics/AnalyticsPage";
import { CoachPage } from "@/pages/Coach/CoachPage";
import { SettingsPage } from "@/pages/Settings/SettingsPage";

export function App() {
  return (
    <ThemeProvider>
      <PwaUpdatePrompt />
      <HashRouter>
        <RouteAnalytics />
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<DashboardPage />} />
            <Route path="/exercises" element={<ExercisesPage />} />
            <Route path="/routines" element={<RoutinesPage />} />
            <Route path="/workout" element={<WorkoutPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/coach" element={<CoachPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </ThemeProvider>
  );
}
