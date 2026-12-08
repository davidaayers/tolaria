import { createContext, createElement, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react'
import type { Settings } from '../types'
import type { ThemeMode } from '../lib/themeMode'
import {
  DEFAULT_APP_LOCALE,
  SYSTEM_UI_LANGUAGE,
  getBrowserLanguagePreferences,
  resolveEffectiveLocale,
  serializeUiLanguagePreference,
  type UiLanguagePreference,
  type AppLocale,
} from '../lib/i18n'
import { DEFAULT_DATE_DISPLAY_FORMAT, normalizeDateDisplayFormat, type DateDisplayFormat } from '../utils/dateDisplay'
import { DEFAULT_EDITOR_FONT, normalizeEditorFont, type EditorFont } from '../utils/editorFont'
import { DEFAULT_EDITOR_FONT_SIZE, normalizeEditorFontSize } from '../utils/editorFontSize'
import { resolveAllNotesFileVisibility } from '../utils/allNotesFileVisibility'
import { useAiAgentPreferences } from './useAiAgentPreferences'
import type { AiAgentsStatus } from '../lib/aiAgents'
import { useDocumentThemeMode } from './useDocumentThemeMode'
import { useTelemetry } from './useTelemetry'
import { useThemeMode } from './useThemeMode'
import { useLoadedLocale } from './useLoadedLocale'
import { useExternalOpenFailureToast } from './useExternalOpenFailureToast'

interface AppPreferencesConfig {
  aiAgentsStatus: AiAgentsStatus
  onToast: (message: string | null) => void
  saveSettings: (settings: Settings) => void | Promise<void>
  settings: Settings
  settingsLoaded: boolean
}

interface AppPreferenceValues {
  appLocale: AppLocale
  dateDisplayFormat: DateDisplayFormat
  editorFont: EditorFont
  editorFontSize: number
}

const DEFAULT_APP_PREFERENCES: AppPreferenceValues = {
  appLocale: DEFAULT_APP_LOCALE,
  dateDisplayFormat: DEFAULT_DATE_DISPLAY_FORMAT,
  editorFont: DEFAULT_EDITOR_FONT,
  editorFontSize: DEFAULT_EDITOR_FONT_SIZE,
}

const AppPreferencesContext = createContext<AppPreferenceValues>(DEFAULT_APP_PREFERENCES)

export function AppPreferencesProvider({
  appLocale = DEFAULT_APP_LOCALE,
  children,
  dateDisplayFormat = DEFAULT_DATE_DISPLAY_FORMAT,
  editorFont = DEFAULT_EDITOR_FONT,
  editorFontSize = DEFAULT_EDITOR_FONT_SIZE,
}: {
  children: ReactNode
  appLocale?: AppLocale
  dateDisplayFormat?: DateDisplayFormat
  editorFont?: EditorFont
  editorFontSize?: number
}) {
  const value = useMemo(
    () => ({ appLocale, dateDisplayFormat, editorFont, editorFontSize }),
    [appLocale, dateDisplayFormat, editorFont, editorFontSize],
  )
  return createElement(AppPreferencesContext.Provider, { value }, children)
}

export function useAppLocale(): AppLocale {
  return useContext(AppPreferencesContext).appLocale
}

export function useDateDisplayFormat(): DateDisplayFormat {
  return useContext(AppPreferencesContext).dateDisplayFormat
}

export function useEditorFont(): EditorFont {
  return useContext(AppPreferencesContext).editorFont
}

export function useEditorFontSize(): number {
  return useContext(AppPreferencesContext).editorFontSize
}

export function useAppPreferences({
  aiAgentsStatus,
  onToast,
  saveSettings,
  settings,
  settingsLoaded,
}: AppPreferencesConfig) {
  const systemLocale = useMemo(
    () => resolveEffectiveLocale(SYSTEM_UI_LANGUAGE, getBrowserLanguagePreferences()),
    [],
  )
  const appLocale = useLoadedLocale(useMemo(
    () => resolveEffectiveLocale(settings.ui_language, [systemLocale]),
    [settings.ui_language, systemLocale],
  ))
  const dateDisplayFormat = useMemo(
    () => normalizeDateDisplayFormat(settings.date_display_format) ?? DEFAULT_DATE_DISPLAY_FORMAT,
    [settings.date_display_format],
  )
  const editorFont = useMemo(
    () => normalizeEditorFont(settings.editor_font) ?? DEFAULT_EDITOR_FONT,
    [settings.editor_font],
  )
  const editorFontSize = useMemo(
    () => normalizeEditorFontSize(settings.editor_font_size) ?? DEFAULT_EDITOR_FONT_SIZE,
    [settings.editor_font_size],
  )
  const allNotesFileVisibility = useMemo(
    () => resolveAllNotesFileVisibility(settings),
    [settings],
  )
  const selectedUiLanguage: UiLanguagePreference = settings.ui_language ?? SYSTEM_UI_LANGUAGE

  useEffect(() => {
    document.documentElement.lang = appLocale
  }, [appLocale])

  useThemeMode(settings.theme_mode, settingsLoaded)
  const documentThemeMode = useDocumentThemeMode()
  const handleToggleThemeMode = useCallback(() => {
    const theme_mode = documentThemeMode === 'dark' ? 'light' : 'dark'
    void saveSettings({ ...settings, theme_mode })
  }, [documentThemeMode, saveSettings, settings])
  const handleSetThemeMode = useCallback((theme_mode: ThemeMode) => {
    if (!settingsLoaded) return
    void saveSettings({ ...settings, theme_mode })
  }, [saveSettings, settings, settingsLoaded])
  const handleSetUiLanguage = useCallback((uiLanguage: UiLanguagePreference) => {
    void saveSettings({ ...settings, ui_language: serializeUiLanguagePreference(uiLanguage) })
  }, [saveSettings, settings])
  const aiAgentPreferences = useAiAgentPreferences({
    settings,
    settingsLoaded,
    saveSettings,
    aiAgentsStatus,
    onToast,
  })

  useTelemetry(settings, settingsLoaded)
  useExternalOpenFailureToast(appLocale, onToast)

  return {
    aiAgentPreferences,
    allNotesFileVisibility,
    appLocale,
    dateDisplayFormat,
    editorFont,
    editorFontSize,
    documentThemeMode,
    handleSetThemeMode,
    handleSetUiLanguage,
    handleToggleThemeMode,
    selectedUiLanguage,
    systemLocale,
  }
}
