export const STORAGE_KEY_PREFIX = 'syntax_';

// Disabled by default so the API key stays in sessionStorage
// and clears when the browser closes unless the user opts into saving it on the device.
export const DEFAULT_REMEMBER_API_KEY = false;

export const STORAGE_KEYS = {
  SESSIONS: 'syntax_ai_sessions_v1',
  ACTIVE_SESSION: 'syntax_ai_active_session_id',
  SETTINGS: 'syntax_ai_settings_v1',
  API_KEY: 'syntax_api_key_v1',
  REMEMBER_API_KEY: 'syntax_remember_api_key_v1',
  LIVE_MODELS: 'syntax_live_free_models_v5',
  VERIFIED_MODELS_SIG: 'syntax_verified_models_sig_v5',
  MODEL_COOLDOWNS: 'syntax_model_cooldowns_v1',
  SIDEBAR_STATE: 'syntax_sidebar_state_v1',
  LAST_PT_DAY: 'syntax_last_pt_day_v1',
} as const;
