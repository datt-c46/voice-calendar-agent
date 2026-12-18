import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import {
  AUTH_CHANGED_EVENT,
  IPC,
  SHORTCUT_EVENT,
  type AuthStatusDTO,
  type CalendarAgentAPI
} from '../shared/ipc'

// Every call goes to the main process, which talks to voice-backend; tokens never reach the renderer.
const api: CalendarAgentAPI = {
  listConversations: (cursor) => ipcRenderer.invoke(IPC.listConversations, cursor),
  listConversationMessages: (page) => ipcRenderer.invoke(IPC.listConversationMessages, page),
  deleteConversation: (id) => ipcRenderer.invoke(IPC.deleteConversation, id),
  deleteAllConversations: () => ipcRenderer.invoke(IPC.deleteAllConversations),
  nameConversations: (request) => ipcRenderer.invoke(IPC.nameConversations, request),
  getUserSettings: () => ipcRenderer.invoke(IPC.getUserSettings),
  updateUserSettings: (patch) => ipcRenderer.invoke(IPC.updateUserSettings, patch),
  getLlmKeys: () => ipcRenderer.invoke(IPC.getLlmKeys),
  saveLlmKey: (provider, apiKey) => ipcRenderer.invoke(IPC.saveLlmKey, { provider, apiKey }),
  changeLlmKey: (provider, change) => ipcRenderer.invoke(IPC.changeLlmKey, { provider, change }),
  removeLlmKey: (provider) => ipcRenderer.invoke(IPC.removeLlmKey, provider),
  testLlmKey: (provider) => ipcRenderer.invoke(IPC.testLlmKey, provider),
  getLocalLlms: () => ipcRenderer.invoke(IPC.getLocalLlms),
  downloadLocalLlm: (id) => ipcRenderer.invoke(IPC.downloadLocalLlm, id),
  cancelLocalLlmDownload: (id) => ipcRenderer.invoke(IPC.cancelLocalLlmDownload, id),
  removeLocalLlm: (id) => ipcRenderer.invoke(IPC.removeLocalLlm, id),
  testLocalLlm: (id) => ipcRenderer.invoke(IPC.testLocalLlm, id),
  keepLocalLlmReady: (id) => ipcRenderer.invoke(IPC.keepLocalLlmReady, id),
  getLocalLlmHardware: () => ipcRenderer.invoke(IPC.getLocalLlmHardware),
  setPreferences: (preferences) => ipcRenderer.invoke(IPC.setPreferences, preferences),
  applyWindowSettings: (settings) => ipcRenderer.invoke(IPC.applyWindowSettings, settings),
  showWindow: () => ipcRenderer.invoke(IPC.showWindow),
  getAppInfo: () => ipcRenderer.invoke(IPC.getAppInfo),
  checkServer: () => ipcRenderer.invoke(IPC.checkServer),
  getFeedbackDetails: (localModel) => ipcRenderer.invoke(IPC.getFeedbackDetails, localModel),
  sendFeedback: (request) => ipcRenderer.invoke(IPC.sendFeedback, request),
  checkWakePhrase: (preferences) => ipcRenderer.invoke(IPC.checkWakePhrase, preferences),
  executeCommand: (request) => ipcRenderer.invoke(IPC.executeCommand, request),
  confirmAction: (actionId) => ipcRenderer.invoke(IPC.confirmAction, actionId),
  rejectAction: (actionId) => ipcRenderer.invoke(IPC.rejectAction, actionId),
  getCalendarStatus: () => ipcRenderer.invoke(IPC.getCalendarStatus),
  listEvents: (query) => ipcRenderer.invoke(IPC.listEvents, query),
  updateEvent: (id, patch) => ipcRenderer.invoke(IPC.updateEvent, { id, patch }),
  getAuthStatus: () => ipcRenderer.invoke(IPC.getAuthStatus),
  signInWithGoogle: () => ipcRenderer.invoke(IPC.signInWithGoogle),
  signInDev: () => ipcRenderer.invoke(IPC.signInDev),
  cancelSignIn: () => ipcRenderer.invoke(IPC.cancelSignIn),
  signOut: () => ipcRenderer.invoke(IPC.signOut),
  disconnectGoogle: () => ipcRenderer.invoke(IPC.disconnectGoogle),
  signOutEverywhere: () => ipcRenderer.invoke(IPC.signOutEverywhere),
  exportData: () => ipcRenderer.invoke(IPC.exportData),
  deleteAccount: () => ipcRenderer.invoke(IPC.deleteAccount),
  onAuthChanged: (listener) => {
    const wrapped = (_event: IpcRendererEvent, status: AuthStatusDTO): void => listener(status)
    ipcRenderer.on(AUTH_CHANGED_EVENT, wrapped)
    return () => {
      ipcRenderer.removeListener(AUTH_CHANGED_EVENT, wrapped)
    }
  },
  onShortcut: (listener) => {
    const wrapped = (): void => listener()
    ipcRenderer.on(SHORTCUT_EVENT, wrapped)
    return () => {
      ipcRenderer.removeListener(SHORTCUT_EVENT, wrapped)
    }
  },
  transcribeAudio: (request) => ipcRenderer.invoke(IPC.transcribeAudio, request),
  getSttStatus: () => ipcRenderer.invoke(IPC.getSttStatus),
  getLocalSpeechStatus: (request) => ipcRenderer.invoke(IPC.getLocalSpeechStatus, request),
  listenLocally: (samples) => ipcRenderer.invoke(IPC.listenLocally, samples),
  piperSynthesize: (request) => ipcRenderer.invoke(IPC.piperSynthesize, request),
  getPiperStatus: () => ipcRenderer.invoke(IPC.getPiperStatus),
  getPiperVoices: () => ipcRenderer.invoke(IPC.getPiperVoices),
  setPiperVoice: (voiceId) => ipcRenderer.invoke(IPC.setPiperVoice, voiceId)
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
