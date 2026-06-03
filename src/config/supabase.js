/**
 * Supabase & 第三方服务配置 — 全局共享
 *
 * Vite 构建时会将 import.meta.env.VITE_* 替换为字符串常量，
 * 编译产物中不会出现 import.meta 运行时引用，微信小程序可正常使用。
 * ⚠️ @supabase/supabase-js 内部使用了运行时 import.meta，仍不可用。
 */

// Supabase
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || ''
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || ''

// 腾讯地图 Key — 逆地理编码（微信小程序 gcj02 坐标系原生匹配）
export const QQ_MAP_KEY = import.meta.env.VITE_QQ_MAP_KEY || ''

// 和风天气 Key — 免费订阅即可
export const QWEATHER_KEY = import.meta.env.VITE_QWEATHER_KEY || ''

// 和风天气 API Host
// ⚠️ 2024 年起和风为每个开发者分配【专属 API Host】（形如 xxxxx.re.qweatherapi.com）
// 新申请的 Key 调用 devapi.qweather.com 会直接 HTTP 403，必须用自己控制台里查到的专属 Host
// 老 Key 仍可继续用 devapi.qweather.com，因此这里允许通过 .env 覆盖，默认走老域名
export const QWEATHER_HOST = (import.meta.env.VITE_QWEATHER_HOST || 'https://devapi.qweather.com').replace(/\/$/, '')
