/**
 * Where people find help and the privacy policy: the About sheet links here,
 * and vite.config.ts writes the address into the privacy and support pages.
 */
export const SITE = 'https://skyloom.kylewillett.com'
export const PRIVACY_URL = `${SITE}/privacy`
export const SUPPORT_URL = `${SITE}/support`
export const SUPPORT_EMAIL = 'skyloom.app@gmail.com'

/**
 * The app's Apple ID, from App Store Connect (App Information → Apple ID),
 * once the app's record exists. Until then the web's About sheet has no
 * App Store link.
 */
export const APP_STORE_ID = ''
export const APP_STORE_URL = APP_STORE_ID ? `https://apps.apple.com/app/id${APP_STORE_ID}` : undefined
