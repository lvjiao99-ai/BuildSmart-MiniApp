<template>
  <view class="container">
    <!-- 日期选择 -->
    <view class="section date-section">
      <text class="section-label">📅 日期</text>
      <picker mode="date" :value="date" @change="onDateChange">
        <view class="date-picker">
          <text class="date-text">{{ date }}</text>
          <text class="arrow">▸</text>
        </view>
      </picker>
    </view>

    <!-- 所属项目 -->
    <view class="section row-section">
      <view class="row-left">
        <text class="section-label">🏗️ 所属项目</text>
        <picker mode="selector" :range="projectList" range-key="name" @change="onProjectChange">
          <view class="project-picker">
            <text :class="selectedProjectIndex >= 0 ? 'project-text' : 'location-placeholder'">{{ selectedProjectIndex >= 0 ? projectList[selectedProjectIndex].name : '请选择所属项目' }}</text>
            <text class="arrow">▸</text>
          </view>
        </picker>
      </view>
    </view>

    <!-- 施工内容 -->
    <view class="section">
      <text class="section-label">📝 施工内容</text>
      <textarea
        class="content-input"
        v-model="content"
        placeholder="请输入今日施工内容…"
        placeholder-style="color: #c0c4cc"
        :maxlength="2000"
        auto-height
        :style="{ minHeight: '240rpx' }"
      />
      <text class="word-count">{{ content.length }}/2000</text>
    </view>

    <!-- 位置 -->
    <view class="section">
      <text class="section-label">📍 位置</text>
      <input class="field-input" v-model="location" placeholder="点击下方按钮获取或手动输入" placeholder-style="color: #c0c4cc" />
    </view>

    <!-- 天气 -->
    <view class="section">
      <text class="section-label">☁️ 天气</text>
      <input class="field-input" v-model="weather" placeholder="定位后自动获取或手动输入" placeholder-style="color: #c0c4cc" />
    </view>

    <!-- 获取定位与天气按钮 -->
    <view class="section location-btn-section">
      <button class="location-btn" :class="{ 'location-btn-loading': locationLoading }" @tap="getLocation" :disabled="locationLoading">
        {{ locationLoading ? '获取中…' : '获取当前定位与天气' }}
      </button>
    </view>

    <!-- 拍照上传 -->
    <view class="section">
      <text class="section-label">📷 现场照片</text>
      <view class="photo-grid">
        <view class="photo-item" v-for="(img, index) in images" :key="index">
          <image :src="img" mode="aspectFill" class="photo-img" @tap="previewImage(index)" />
          <view class="photo-delete" @tap="deleteImage(index)">✕</view>
        </view>
        <view class="photo-add" @tap="takePhoto" v-if="images.length < 3">
          <text class="add-icon">+</text>
          <text class="add-text">拍照</text>
        </view>
      </view>
    </view>

    <!-- 提交按钮 -->
    <view class="submit-wrapper">
      <button type="primary" @click="submitLog">提交日志</button>
    </view>


    <view class="log-list">
      <text class="log-list-title">📋 历史日志</text>
      <view class="log-item" v-for="(item, idx) in logList" :key="item.id || idx">
        <view class="log-header">
          <text class="log-date">{{ item.log_date }}</text>
          <text class="log-status">{{ item.status }}</text>
        </view>
        <text class="log-project" v-if="item.project_name">🏗️ {{ item.project_name }}</text>
        <text class="log-content">{{ item.content }}</text>
        <view class="log-meta" v-if="item.weather || item.location">
          <text class="log-meta-item" v-if="item.weather">☁️ {{ item.weather }}</text>
          <text class="log-meta-item" v-if="item.location">📍 {{ item.location }}</text>
        </view>
        <!-- 照片展示 -->
        <view class="log-photos" v-if="parsePhotoUrls(item.photo_urls).length > 0">
          <image
            v-for="(url, imgIdx) in parsePhotoUrls(item.photo_urls)"
            :key="imgIdx"
            :src="url"
            mode="aspectFill"
            class="log-photo-img"
            @tap="previewLogPhoto(parsePhotoUrls(item.photo_urls), imgIdx)"
          />
        </view>
      </view>
      <view class="log-empty" v-if="logList.length === 0 && !logLoading">
        <text class="log-empty-text">暂无日志记录</text>
      </view>
      <view class="log-loading" v-if="logLoading">
        <text class="log-loading-text">加载中...</text>
      </view>
    </view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { SUPABASE_URL, SUPABASE_ANON_KEY, QQ_MAP_KEY, QWEATHER_KEY, QWEATHER_HOST } from '@/config/supabase.js'

// 当前日期工具函数
const formatDate = (d) => {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

// 表单字段（与模板里的 v-model 保持一致）
const date = ref(formatDate(new Date()))
const content = ref('')
const location = ref('')
const locationLoading = ref(false)  // 定位加载中
const latLng = ref({ lat: '', lng: '' })  // 缓存经纬度供天气接口使用
const weather = ref('')
const images = ref([])
const tenantId = ref('')
const submitting = ref(false)
const logList = ref([])
const logLoading = ref(false)

// 表单数据（含 project_id 供提交）
const formData = ref({
  project_id: ''
})

// 项目下拉相关
const projectList = ref([])           // [{id, name}, ...]
const selectedProjectIndex = ref(-1)  // 选中的索引

// 拉取项目列表
const fetchProjects = async () => {
  try {
    const userInfo = uni.getStorageSync('userInfo')
    const accessToken = userInfo?.access_token || ''
    // 关键修复：无 token 时回退用 anon key，否则 Supabase 会在认证层拒绝空 Bearer
    const bearer = accessToken || SUPABASE_ANON_KEY

    const res = await new Promise((resolve, reject) => {
      uni.request({
        url: `${SUPABASE_URL}/rest/v1/projects`,
        method: 'GET',
        header: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${bearer}`,
          'Content-Type': 'application/json',
        },
        data: {
          select: 'id,name',
          order: 'name.asc',
        },
        success: resolve,
        fail: reject,
      })
    })

    console.log('=== 调试：拉取项目结果 ===', res.data, res.statusCode !== 200 ? res.data : null)

    if (res.statusCode === 200 && Array.isArray(res.data)) {
      projectList.value = res.data
    } else {
      console.error('加载项目列表失败：', res.statusCode, res.data)
      uni.showToast({ title: '加载项目失败', icon: 'none' })
    }
  } catch (e) {
    console.error('加载项目列表异常：', e)
    uni.showToast({ title: '加载项目失败', icon: 'none' })
  }
}

// 项目选择变更
const onProjectChange = (e) => {
  selectedProjectIndex.value = e.detail.value
  formData.value.project_id = projectList.value[selectedProjectIndex.value].id
}

// 解析 photo_urls 字段为 URL 数组
const parsePhotoUrls = (photoUrls) => {
  if (!photoUrls) return []
  try {
    const arr = typeof photoUrls === 'string' ? JSON.parse(photoUrls) : photoUrls
    return Array.isArray(arr) ? arr : []
  } catch (e) {
    console.warn('[parsePhotoUrls] 解析失败:', e)
    return []
  }
}

// 预览日志照片
const previewLogPhoto = (urls, index) => {
  uni.previewImage({
    current: urls[index],
    urls: urls
  })
}

// 拉取日志列表
const fetchLogs = async () => {
  logLoading.value = true
  try {
    const userInfo = uni.getStorageSync('userInfo')
    const accessToken = userInfo?.access_token || SUPABASE_ANON_KEY
    const bearer = accessToken || SUPABASE_ANON_KEY

    const res = await new Promise((resolve, reject) => {
      uni.request({
        url: `${SUPABASE_URL}/rest/v1/daily_logs`,
        method: 'GET',
        header: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${bearer}`,
          'Content-Type': 'application/json',
        },
        data: {
          select: 'id,log_date,content,weather,location,photo_urls,status,project:project_id(name)',
          order: 'log_date.desc',
          limit: 50,
        },
        success: resolve,
        fail: reject,
      })
    })

    if (res.statusCode === 200 && Array.isArray(res.data)) {
      // 处理 Supabase 外键关联返回的 project 对象
      logList.value = res.data.map(item => ({
        ...item,
        project_name: item.project?.name || ''
      }))
    } else {
      console.error('加载日志列表失败：', res.statusCode, res.data)
    }
  } catch (e) {
    console.error('加载日志列表异常：', e)
  } finally {
    logLoading.value = false
  }
}

// 页面加载时拉取项目列表和租户ID
onLoad(() => {
  fetchProjects()
  fetchTenantId()
  fetchLogs()
})

// 日期变更
const onDateChange = (e) => {
  date.value = e.detail.value
}

// Base64 解码（兼容微信小程序，替代 atob）
const base64Decode = (str) => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
  let output = ''
  let i = 0
  let input = str.replace(/[^A-Za-z0-9+/=]/g, '')
  // 关键修复：base64url 无填充时长度可能不是4的倍数，必须补齐 '='，
  // 否则 chars.indexOf('') 会返回 0 而非 64，末尾会多出垃圾字节导致 JSON.parse 失败
  while (input.length % 4 !== 0) {
    input += '='
  }
  while (i < input.length) {
    const enc1 = chars.indexOf(input.charAt(i++))
    const enc2 = chars.indexOf(input.charAt(i++))
    const enc3 = chars.indexOf(input.charAt(i++))
    const enc4 = chars.indexOf(input.charAt(i++))
    const chr1 = (enc1 << 2) | (enc2 >> 4)
    const chr2 = ((enc2 & 15) << 4) | (enc3 >> 2)
    const chr3 = ((enc3 & 3) << 6) | enc4
    output += String.fromCharCode(chr1)
    if (enc3 !== 64) output += String.fromCharCode(chr2)
    if (enc4 !== 64) output += String.fromCharCode(chr3)
  }
  return output
}

// 从 JWT token 解析 tenant_id
const parseTenantIdFromJWT = (token) => {
  try {
    const payloadB64 = token.split('.')[1]
    const payloadJson = decodeURIComponent(
      base64Decode(payloadB64.replace(/-/g, '+').replace(/_/g, '/'))
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    )
    const claims = JSON.parse(payloadJson)
    console.log('[parseJWT] claims keys:', Object.keys(claims))
    return claims?.app_metadata?.tenant_id || claims?.user_metadata?.tenant_id || claims?.tenant_id || ''
  } catch (e) {
    console.error('[parseJWT] 解析异常:', e)
    return ''
  }
}

// 获取当前用户的 tenant_id
const fetchTenantId = async () => {
  try {
    const userInfo = uni.getStorageSync('userInfo')
    if (!userInfo?.id) return

    // 1. 优先从本地缓存读取（登录时已存储）
    if (userInfo.tenant_id) {
      tenantId.value = userInfo.tenant_id
      console.log('[fetchTenantId] 从缓存获取tenant_id:', tenantId.value)
      return
    }

    // 2. 缓存没有，尝试从 JWT 解析
    if (userInfo.access_token) {
      const fromJWT = parseTenantIdFromJWT(userInfo.access_token)
      if (fromJWT) {
        tenantId.value = fromJWT
        // 回写缓存
        userInfo.tenant_id = fromJWT
        uni.setStorageSync('userInfo', userInfo)
        console.log('[fetchTenantId] 从JWT解析tenant_id:', tenantId.value)
        return
      }
    }

    // 3. JWT 也没有，回退查询 profiles 表
    const accessToken = userInfo.access_token || SUPABASE_ANON_KEY

    const queryOnce = (filterField) => new Promise((resolve, reject) => {
      uni.request({
        url: `${SUPABASE_URL}/rest/v1/profiles`,
        method: 'GET',
        header: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        data: {
          select: 'tenant_id',
          [filterField]: `eq.${userInfo.id}`,
        },
        success: resolve,
        fail: reject,
      })
    })

    // 先试 id 字段
    let res = await queryOnce('id')
    console.log('[fetchTenantId] profiles?id=eq 查询结果:', res.statusCode, res.data)

    if (res.statusCode === 200 && Array.isArray(res.data) && res.data.length > 0) {
      tenantId.value = res.data[0].tenant_id
    } else {
      // 再试 user_id 字段
      res = await queryOnce('user_id')
      console.log('[fetchTenantId] profiles?user_id=eq 查询结果:', res.statusCode, res.data)
      if (res.statusCode === 200 && Array.isArray(res.data) && res.data.length > 0) {
        tenantId.value = res.data[0].tenant_id
      } else {
        console.warn('[fetchTenantId] 未获取到tenant_id，请检查 profiles 表结构与 RLS 策略')
      }
    }

    // 同步回写本地缓存，避免下次重复查询
    if (tenantId.value) {
      const stored = uni.getStorageSync('userInfo') || {}
      stored.tenant_id = tenantId.value
      uni.setStorageSync('userInfo', stored)
    }
  } catch (e) {
    console.error('[fetchTenantId] 异常:', e)
  }
}

// 获取定位 → 逆地理编码 + 天气
const getLocation = () => {
  if (locationLoading.value) return

  // 前置校验：Key 是否已配置
  if (!QQ_MAP_KEY && !QWEATHER_KEY) {
    uni.showToast({ title: '未配置地图/天气 Key', icon: 'none', duration: 2500 })
    console.error('[getLocation] QQ_MAP_KEY 和 QWEATHER_KEY 均为空，请检查 .env 配置')
    return
  }

  locationLoading.value = true

  uni.getLocation({
    type: 'gcj02',
    isHighAccuracy: true,
    success: async (res) => {
      const { latitude, longitude } = res
      latLng.value = { lat: latitude, lng: longitude }
      console.log('[getLocation] 原始经纬度:', { latitude, longitude })

      // 并行请求：逆地理编码 + 天气
      try {
        const [addrRes, weatherRes] = await Promise.allSettled([
          reverseGeocode(latitude, longitude),
          getWeather(latitude, longitude)
        ])

        // 处理逆地理编码结果
        if (addrRes.status === 'fulfilled' && addrRes.value) {
          location.value = addrRes.value
        } else {
          // 逆地理编码失败，回退填经纬度
          location.value = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`
          const reason = addrRes.status === 'rejected' ? addrRes.reason : '接口未返回地址'
          console.error('[getLocation] 逆地理编码失败原因:', reason)
          uni.showToast({ title: '地址解析失败，已填经纬度', icon: 'none', duration: 2500 })
        }

        // 处理天气结果
        if (weatherRes.status === 'fulfilled' && weatherRes.value) {
          weather.value = weatherRes.value
        } else {
          weather.value = ''
          const reason = weatherRes.status === 'rejected' ? weatherRes.reason : '接口未返回天气'
          console.error('[getLocation] 天气获取失败原因:', reason)
          uni.showToast({ title: '天气获取失败', icon: 'none', duration: 2000 })
        }
      } catch (e) {
        console.error('[getLocation] 并行请求异常:', e)
        location.value = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`
      } finally {
        locationLoading.value = false
      }
    },
    fail: (err) => {
      locationLoading.value = false
      console.error('[getLocation] uni.getLocation fail:', err)
      const msg = err?.errMsg || ''
      if (msg.includes('auth deny') || msg.includes('auth denied')) {
        uni.showModal({
          title: '需要定位权限',
          content: '请在小程序设置中开启定位权限',
          confirmText: '去设置',
          success: (r) => { if (r.confirm) uni.openSetting() }
        })
      } else {
        uni.showToast({ title: '定位失败：' + msg, icon: 'none', duration: 2500 })
      }
    }
  })
}

// 腾讯地图逆地理编码：经纬度 → 地址文字
const reverseGeocode = (lat, lng) => {
  if (!QQ_MAP_KEY) {
    console.error('[reverseGeocode] QQ_MAP_KEY 未配置')
    uni.showToast({ title: '腾讯地图Key未配置', icon: 'none' })
    return Promise.resolve('')
  }
  // 腾讯地图 location 支持高精度，但为统一日志统一保留 6 位小数
  const locParam = `${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`
  return new Promise((resolve, reject) => {
    uni.request({
      url: 'https://apis.map.qq.com/ws/geocoder/v1/',
      method: 'GET',
      timeout: 15000,
      data: {
        location: locParam,
        key: QQ_MAP_KEY,
        get_poi: 0,
      },
      success: (res) => {
        console.log('[reverseGeocode] 完整响应:', res.statusCode, res.data)
        if (res.statusCode === 200 && res.data?.status === 0) {
          // formatted_addresses.recommend 优先；其次 rough_addr；最后 address
          const addr = res.data.result?.formatted_addresses?.recommend
            || res.data.result?.formatted_addresses?.rough_addr
            || res.data.result?.address
            || ''
          console.log('[reverseGeocode] 地址:', addr)
          resolve(addr)
        } else {
          // 把腾讯返回的 status/message 抛出来，方便定位是 Key 限制/SK 校验/referer 等
          const errMsg = `腾讯地图错误 status=${res.data?.status} message=${res.data?.message || 'unknown'}`
          console.error('[reverseGeocode]', errMsg)
          reject(new Error(errMsg))
        }
      },
      fail: (err) => {
        console.error('[reverseGeocode] 请求失败:', err)
        reject(err)
      },
    })
  })
}

// 和风天气：根据经纬度获取当前天气
const getWeather = (lat, lng) => {
  if (!QWEATHER_KEY) {
    console.error('[getWeather] QWEATHER_KEY 未配置')
    uni.showToast({ title: '和风天气Key未配置', icon: 'none' })
    return Promise.resolve('')
  }
  // 关键：和风天气 v7 location 经纬度【最多支持 2 位小数】，否则返回 code:'400'
  // 这是模拟器下高精度坐标获取天气失败的根因
  const locParam = `${Number(lng).toFixed(2)},${Number(lat).toFixed(2)}`
  const apiUrl = `${QWEATHER_HOST}/v7/weather/now`
  console.log('[getWeather] 请求 url:', apiUrl, '| location:', locParam)
  return new Promise((resolve, reject) => {
    uni.request({
      url: apiUrl,
      method: 'GET',
      timeout: 15000,
      data: {
        location: locParam   // 经度在前，官方文档要求；且最多保留 2 位小数
      },
      header: {
        'X-QW-Api-Key': QWEATHER_KEY
      },
      success: (res) => {
        // 用 JSON.stringify 避免控制台折叠 error 对象看不到内容
        const dataStr = (() => { try { return JSON.stringify(res.data) } catch (e) { return String(res.data) } })()
        console.log('[getWeather] 完整响应 httpStatus=', res.statusCode, 'data=', dataStr)
        if (res.statusCode === 200 && res.data?.code === '200') {
          const now = res.data.now
          const result = `${now.text} ${now.temp}°C`
          console.log('[getWeather] 天气:', result)
          resolve(result)
        } else if (res.statusCode === 403) {
          // 和风新 Key 必须用专属 Host，否则 devapi.qweather.com 返回 403
          const tip = `和风天气 HTTP 403：当前 Host=${QWEATHER_HOST}\n原因可能是你的 Key 是 2024 年后申请的新 Key，必须用【控制台专属 API Host】\n请在 .env 配置 VITE_QWEATHER_HOST=https://xxxxx.re.qweatherapi.com`
          console.error('[getWeather]', tip, '| body:', dataStr)
          reject(new Error(tip))
        } else {
          // 400=参数错误 401=Key错 402=超量 404=地区不支持
          const errMsg = `和风天气错误 httpStatus=${res.statusCode} code=${res.data?.code} body=${dataStr}`
          console.error('[getWeather]', errMsg)
          reject(new Error(errMsg))
        }
      },
      fail: (err) => {
        console.error('[getWeather] 请求失败:', err)
        reject(err)
      },
    })
  })
}

// 拍照上传
const takePhoto = () => {
  uni.chooseImage({
    count: 3 - images.value.length,
    sourceType: ['camera', 'album'],
    success: (res) => {
      images.value = [...images.value, ...res.tempFilePaths]
    },
    fail: () => {
      // 用户取消，不做处理
    }
  })
}

// 预览图片
const previewImage = (index) => {
  uni.previewImage({
    current: index,
    urls: images.value
  })
}

// 删除图片
const deleteImage = (index) => {
  images.value.splice(index, 1)
}

// 正式版：上传图片到 Supabase Storage
const uploadImages = async (currentTenantId) => {
  if (!currentTenantId) {
    uni.showToast({ title: '缺少租户信息，无法上传', icon: 'none' })
    throw new Error('缺少租户ID')
  }

  const userInfo = uni.getStorageSync('userInfo')
  const accessToken = userInfo?.access_token || ''
  if (!accessToken) {
    throw new Error('未登录或会话过期，请重新登录')
  }
  const photoUrls = []
  const bucketName = 'daily-log-photos'

  for (let i = 0; i < images.value.length; i++) {
    const localPath = images.value[i]
    const randomStr = Math.random().toString(36).substring(2, 8)
    const storagePath = `${currentTenantId}/${date.value}_${randomStr}.jpg`
    const uploadUrl = `${SUPABASE_URL}/storage/v1/object/${bucketName}/${storagePath}`
    
    console.log(`准备上传第${i + 1}/${images.value.length}张图片，路径:`, storagePath)

    try {
      const res = await new Promise((resolve, reject) => {
        const uploadTask = uni.uploadFile({
          url: uploadUrl, 
          filePath: localPath,
          name: 'file', 
          timeout: 60000, // 真机上传超时控制：60秒
          header: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${accessToken}`,
          },
          success: (uploadRes) => resolve(uploadRes),
          fail: (err) => reject(err)
        })
        // 上传进度日志（方便真机调试卡顿问题）
        if (uploadTask && uploadTask.onProgressUpdate) {
          uploadTask.onProgressUpdate((p) => {
            if (p.progress % 25 === 0) {
              console.log(`[upload] 第${i + 1}张 进度 ${p.progress}%`)
            }
          })
        }
      })

      if (res.statusCode === 200) {
        const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${bucketName}/${storagePath}`
        console.log('上传成功，URL:', publicUrl)
        photoUrls.push(publicUrl)
      } else {
        console.error('图片上传失败，状态码:', res.statusCode, '返回数据:', res.data)
        // 401/403 主要是 token 过期或 RLS 拒绝
        if (res.statusCode === 401 || res.statusCode === 403) {
          throw new Error('会话过期或无上传权限，请重新登录')
        }
        throw new Error(`图片上传失败(HTTP ${res.statusCode})`)
      }
    } catch (error) {
      console.error('上传过程发生异常:', error)
      throw error // 抛出异常，让外层捕获
    }
  }

  return photoUrls
}

// 带超时和重试的 uni.request 封装（网络失败或5xx自动重试1次）
const requestWithRetry = (options, maxRetries = 1) => {
  return new Promise((resolve, reject) => {
    let attempt = 0

    const tryRequest = () => {
      attempt++
      uni.request({
        ...options,
        timeout: 30000, // 30秒超时
        success: (res) => {
          // 5xx 服务端错误时重试（4xx客户端错误重试无意义）
          if (res.statusCode >= 500 && attempt <= maxRetries) {
            console.warn(`[requestWithRetry] 服务端错误(HTTP ${res.statusCode})，第${attempt}次重试...`)
            setTimeout(tryRequest, 1000)
            return
          }
          resolve(res)
        },
        fail: (err) => {
          if (attempt <= maxRetries) {
            console.warn(`[requestWithRetry] 网络请求失败，第${attempt}次重试...`, err.errMsg || err)
            setTimeout(tryRequest, 1000)
            return
          }
          reject(err)
        },
      })
    }

    tryRequest()
  })
}

// 提交施工日志
const submitLog = async () => {
  if (submitting.value) return

  // 1. 必填校验
  if (!formData.value.project_id) {
    uni.showToast({ title: '请选择所属项目', icon: 'none' })
    return
  }
  if (!content.value || !content.value.trim()) {
    uni.showToast({ title: '请输入施工内容', icon: 'none' })
    return
  }

  // 2. 确保拿到 tenant_id（缓存没有则主动拉取一次）
  if (!tenantId.value) {
    await fetchTenantId()
  }
  if (!tenantId.value) {
    uni.showToast({ title: '租户信息缺失，请重新登录', icon: 'none' })
    return
  }

  submitting.value = true
  let loadingShown = false

  try {
    // 3. 上传图片到 Supabase Storage
    let photoUrls = []
    if (images.value.length > 0) {
      uni.showLoading({ title: '上传图片中...', mask: true })
      loadingShown = true
      try {
        photoUrls = await uploadImages(tenantId.value)
      } catch (uploadErr) {
        console.error('图片上传失败：', uploadErr)
        // 先关掉上传 loading 再弹框，避免遮挡
        uni.hideLoading()
        loadingShown = false
        const errMsg = uploadErr?.errMsg || uploadErr?.message || String(uploadErr)
        uni.showModal({
          title: '图片上传失败',
          content: errMsg,
          showCancel: false,
        })
        return
      }
      // 上传完成先关闭，下面重新 show，避免 showLoading 不配对
      uni.hideLoading()
      loadingShown = false
    }

    // 4. 组装要写入数据库的数据
    const accessToken = uni.getStorageSync('userInfo')?.access_token || ''
    if (!accessToken) {
      uni.showModal({
        title: '未登录',
        content: '未检测到登录态，请先登录后重试',
        showCancel: false,
      })
      return
    }

    const payload = {
      project_id: formData.value.project_id,
      log_date: date.value,
      content: content.value,
      weather: weather.value || '',
      location: location.value || '',
      photo_urls: photoUrls,
      status: '已提交',
      tenant_id: tenantId.value,
    }

    console.log('准备提交的数据：', payload)

    uni.showLoading({ title: '提交中...', mask: true })
    loadingShown = true

    // 5. 用 requestWithRetry 提交（含30秒超时 + 失败自动重试1次）
    // 关键：真机 uni.request POST 不会自动 JSON 序列化，必须手动 JSON.stringify
    let res
    try {
      res = await requestWithRetry({
        url: `${SUPABASE_URL}/rest/v1/daily_logs`,
        method: 'POST',
        header: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation',
        },
        data: JSON.stringify(payload),
      })
    } catch (networkErr) {
      // 网络级错误（重试1次后仍失败）
      console.error('[submitLog] 网络请求异常（已重试1次）：', networkErr)
      const errMsg = networkErr.errMsg || networkErr.message || String(networkErr)
      uni.showModal({
        title: '网络请求失败',
        content: `重试1次后仍失败\n错误信息：${errMsg}\n\n请检查：\n1. 网络连接\n2. Supabase 域名已在微信后台 request 合法域名中配置`,
        showCancel: false,
      })
      return
    }

    // 6. 处理结果（Supabase 插入成功返回 201）
    if (res.statusCode >= 200 && res.statusCode < 300) {
      console.log('Supabase Success:', res.data)
      uni.showToast({ title: '提交成功！', icon: 'success' })
      content.value = ''
      images.value = []
      // 刷新日志列表
      fetchLogs()
    } else if (res.statusCode === 401) {
      console.error('Supabase 401:', res.data)
      uni.showModal({
        title: '会话已过期',
        content: '登录态已失效，请退出重新登录后重试提交',
        showCancel: false,
      })
    } else if (res.statusCode === 403) {
      console.error('Supabase 403:', res.data)
      uni.showModal({
        title: '无提交权限',
        content: `RLS 策略拒绝：${JSON.stringify(res.data).substring(0, 200)}`,
        showCancel: false,
      })
    } else {
      console.error('Supabase Error:', res.statusCode, res.data)
      const msg = (res.data && (res.data.message || res.data.hint)) || `HTTP ${res.statusCode}`
      const detailInfo = `状态码: ${res.statusCode}\n响应数据: ${JSON.stringify(res.data).substring(0, 200)}`
      uni.showModal({
        title: '提交失败',
        content: `${msg}\n\n${detailInfo}`,
        showCancel: false,
      })
    }
  } catch (e) {
    console.error('提交异常：', e)
    const errMsg = e.errMsg || e.message || String(e)
    uni.showModal({
      title: '提交异常',
      content: `未知错误：${errMsg}`,
      showCancel: false,
    })
  } finally {
    submitting.value = false
    if (loadingShown) {
      uni.hideLoading()
    }
  }
}
</script>

<style>
page {
  background-color: #f5f7fa;
}

.container {
  min-height: 100vh;
  background-color: #f5f7fa;
  padding: 24rpx;
  padding-bottom: 160rpx;
  box-sizing: border-box;
}

.section {
  background-color: #ffffff;
  border-radius: 16rpx;
  padding: 28rpx;
  margin-bottom: 20rpx;
  box-shadow: 0 2rpx 12rpx rgba(0, 0, 0, 0.04);
}

.section-label {
  font-size: 30rpx;
  font-weight: 600;
  color: #303133;
  margin-bottom: 16rpx;
  display: block;
}

/* 日期选择 */
.date-section {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.date-section .section-label {
  margin-bottom: 0;
}

.date-picker {
  display: flex;
  align-items: center;
}

.date-picker .arrow {
  margin-left: 8rpx;
}

.date-text {
  font-size: 30rpx;
  color: #409eff;
  font-weight: 500;
}

.arrow {
  font-size: 28rpx;
  color: #c0c4cc;
}

/* 施工内容 */
.content-input {
  width: 100%;
  min-height: 240rpx;
  font-size: 28rpx;
  line-height: 1.6;
  color: #606266;
  padding: 16rpx;
  background-color: #f9fafb;
  border-radius: 12rpx;
  border: 1rpx solid #ebeef5;
  box-sizing: border-box;
}

.word-count {
  display: block;
  text-align: right;
  font-size: 24rpx;
  color: #c0c4cc;
  margin-top: 8rpx;
}

/* 项目选择器 */
.project-picker {
  display: flex;
  align-items: center;
  margin-left: 16rpx;
}

.project-text {
  font-size: 26rpx;
  color: #409eff;
  font-weight: 500;
  max-width: 360rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 定位 & 天气行 */
.row-section {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.row-left {
  display: flex;
  align-items: center;
  flex: 1;
}

.row-left .location-text,
.row-left .weather-text,
.row-left .location-placeholder {
  margin-left: 16rpx;
}

.row-left .section-label {
  margin-bottom: 0;
  flex-shrink: 0;
}

.location-text,
.weather-text {
  font-size: 26rpx;
  color: #606266;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.location-placeholder {
  font-size: 26rpx;
  color: #c0c4cc;
}

/* 位置/天气输入框 */
.field-input {
  width: 100%;
  height: 72rpx;
  font-size: 28rpx;
  color: #606266;
  padding: 0 20rpx;
  background-color: #f9fafb;
  border-radius: 12rpx;
  border: 1rpx solid #ebeef5;
  box-sizing: border-box;
}

/* 获取定位与天气按钮 */
.location-btn-section {
  padding: 0;
  background-color: transparent;
  box-shadow: none;
}

.location-btn {
  width: 100%;
  height: 80rpx;
  line-height: 80rpx;
  background-color: #409eff;
  color: #ffffff;
  font-size: 30rpx;
  font-weight: 500;
  border-radius: 40rpx;
  border: none;
  text-align: center;
}

.location-btn[disabled],
.location-btn-loading {
  background-color: #a0cfff;
  color: #ffffff;
}

/* 照片区域 */
.photo-grid {
  display: flex;
  flex-wrap: wrap;
  margin-top: 8rpx;
}

.photo-item,
.photo-add {
  margin-right: 16rpx;
  margin-bottom: 16rpx;
}

.photo-item {
  position: relative;
  width: 200rpx;
  height: 200rpx;
  border-radius: 12rpx;
  overflow: hidden;
}

.photo-img {
  width: 100%;
  height: 100%;
}

.photo-delete {
  position: absolute;
  top: 4rpx;
  right: 4rpx;
  width: 40rpx;
  height: 40rpx;
  background-color: rgba(0, 0, 0, 0.5);
  color: #ffffff;
  font-size: 24rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
}

.photo-add {
  width: 200rpx;
  height: 200rpx;
  border: 2rpx dashed #dcdfe6;
  border-radius: 12rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background-color: #f9fafb;
}

.add-icon {
  font-size: 56rpx;
  color: #c0c4cc;
  line-height: 1;
}

.add-text {
  font-size: 24rpx;
  color: #909399;
  margin-top: 8rpx;
}

/* 日志列表 */
.log-list {
  margin-top: 20rpx;
  padding-bottom: 180rpx;
}

.log-list-title {
  font-size: 32rpx;
  font-weight: 600;
  color: #303133;
  margin-bottom: 20rpx;
  display: block;
}

.log-item {
  background-color: #ffffff;
  border-radius: 16rpx;
  padding: 28rpx;
  margin-bottom: 20rpx;
  box-shadow: 0 2rpx 12rpx rgba(0, 0, 0, 0.04);
}

.log-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12rpx;
}

.log-date {
  font-size: 30rpx;
  font-weight: 600;
  color: #303133;
}

.log-status {
  font-size: 24rpx;
  color: #409eff;
  background-color: #ecf5ff;
  padding: 4rpx 16rpx;
  border-radius: 20rpx;
}

.log-project {
  font-size: 26rpx;
  color: #909399;
  margin-bottom: 10rpx;
  display: block;
}

.log-content {
  font-size: 28rpx;
  color: #606266;
  line-height: 1.6;
  margin-bottom: 12rpx;
  display: block;
  word-break: break-all;
}

.log-meta {
  display: flex;
  flex-wrap: wrap;
  margin-bottom: 12rpx;
}

.log-meta-item {
  font-size: 24rpx;
  color: #909399;
  margin-right: 24rpx;
}

/* 日志照片 */
.log-photos {
  display: flex;
  flex-wrap: wrap;
  margin-top: 8rpx;
}

.log-photo-img {
  width: 160rpx;
  height: 160rpx;
  border-radius: 8rpx;
  margin-right: 10rpx;
  margin-bottom: 10rpx;
}

.log-empty {
  text-align: center;
  padding: 60rpx 0;
}

.log-empty-text {
  font-size: 28rpx;
  color: #c0c4cc;
}

.log-loading {
  text-align: center;
  padding: 40rpx 0;
}

.log-loading-text {
  font-size: 28rpx;
  color: #909399;
}

/* 提交按钮 */
.submit-wrapper {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 100rpx;
  padding: 24rpx 32rpx;
  /* 兼容 iOS 安全区 */
  padding-bottom: calc(24rpx + env(safe-area-inset-bottom));
  padding-bottom: calc(24rpx + constant(safe-area-inset-bottom));
  background-color: #ffffff;
  box-shadow: 0 -2rpx 12rpx rgba(0, 0, 0, 0.06);
}

.submit-btn {
  width: 100%;
  height: 88rpx;
  line-height: 88rpx;
  background-color: #409eff;
  color: #ffffff;
  font-size: 32rpx;
  font-weight: 600;
  border-radius: 44rpx;
  border: none;
  text-align: center;
}

.submit-btn[disabled] {
  background-color: #a0cfff;
  color: #ffffff;
}
</style>
