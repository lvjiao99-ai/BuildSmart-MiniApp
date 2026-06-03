<template>
  <view class="login-page">
    <view class="login-card">
      <!-- Logo & 标题 -->
      <view class="header">
        <image class="logo" src="/static/logo.png" mode="aspectFit" />
        <text class="title">BuildSmart</text>
        <text class="subtitle">施工管理平台</text>
      </view>

      <!-- 表单 -->
      <view class="form">
        <view class="form-item">
          <text class="label">邮箱</text>
          <input
            class="input"
            type="text"
            v-model="email"
            placeholder="请输入邮箱"
            placeholder-style="color: #c0c4cc"
            :disabled="loading"
          />
        </view>

        <view class="form-item">
          <text class="label">密码</text>
          <input
            class="input"
            type="text"
            :password="!showPassword"
            v-model="password"
            placeholder="请输入密码"
            placeholder-style="color: #c0c4cc"
            :disabled="loading"
          />
          <text class="toggle-pwd" @tap="showPassword = !showPassword">
            {{ showPassword ? '隐藏' : '显示' }}
          </text>
        </view>

        <button class="login-btn" :disabled="loading" @tap="handleLogin">
          {{ loading ? '登录中...' : '登 录' }}
        </button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'

// ⚠️ 微信小程序不支持 import.meta.env，也跑不了 @supabase/supabase-js
// 直接写常量，与 daily-log 页面保持一致
const SUPABASE_URL = 'https://pijvnjeegjycjklmfqml.supabase.co'
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBpanZuamVlZ2p5Y2prbG1mcW1sIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk0Mzg5NDYsImV4cCI6MjA5NTAxNDk0Nn0.9N49PcIn5HZ8-MeHIQG9QolYeA1-GASdW6A-SC16N4Q'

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

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const loading = ref(false)

/**
 * 登录逻辑
 * 调用 Supabase Auth REST API（等价于 supabase.auth.signInWithPassword）
 * 微信小程序不支持 @supabase/supabase-js，故用 uni.request 直连
 */
const handleLogin = async () => {
  // 前端校验
  if (!email.value.trim()) {
    uni.showToast({ title: '请输入邮箱', icon: 'none' })
    return
  }
  if (!password.value) {
    uni.showToast({ title: '请输入密码', icon: 'none' })
    return
  }

  loading.value = true
  uni.showLoading({ title: '登录中...' })

  try {
    const requestUrl = `${SUPABASE_URL}/auth/v1/token?grant_type=password`
    console.log('[Login] 请求地址:', requestUrl)

    const res = await new Promise((resolve, reject) => {
      uni.request({
        url: requestUrl,
        method: 'POST',
        timeout: 15000,
        header: {
          'apikey': SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
        },
        data: JSON.stringify({
          email: email.value.trim(),
          password: password.value,
        }),
        success: (r) => {
          console.log('[Login] 响应:', r.statusCode, r.data)
          resolve(r)
        },
        fail: (err) => {
          console.error('[Login] 请求失败:', err)
          reject(err)
        },
      })
    })

    // Supabase Auth 成功返回 200，body 含 access_token / user
    if (res.statusCode === 200 && res.data && res.data.user) {
      // 登录成功后从 JWT 解析 tenant_id（兼容所有表结构，无需额外 API 调用）
      let tenant_id = ''
      try {
        const payloadB64 = res.data.access_token.split('.')[1]
        const payloadJson = decodeURIComponent(
          base64Decode(payloadB64.replace(/-/g, '+').replace(/_/g, '/'))
            .split('')
            .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
            .join('')
        )
        const claims = JSON.parse(payloadJson)
        // Supabase 常见位置：app_metadata.tenant_id 或 user_metadata.tenant_id 或 直接 claims.tenant_id
        tenant_id =
          claims?.app_metadata?.tenant_id ||
          claims?.user_metadata?.tenant_id ||
          claims?.tenant_id ||
          ''
        console.log('[Login] JWT解析tenant_id:', tenant_id || '(未找到)', 'claims keys:', Object.keys(claims))
      } catch (e) {
        console.error('[Login] JWT解析异常:', e)
      }

      // JWT 没找到则回退查询 users 表
      if (!tenant_id) {
        try {
          const userRes = await new Promise((resolve, reject) => {
            uni.request({
              url: `${SUPABASE_URL}/rest/v1/users`,
              method: 'GET',
              header: {
                'apikey': SUPABASE_ANON_KEY,
                'Authorization': `Bearer ${res.data.access_token}`,
                'Content-Type': 'application/json',
              },
              data: {
                select: 'tenant_id',
                id: `eq.${res.data.user.id}`,
              },
              success: resolve,
              fail: reject,
            })
          })
          console.log('[Login] users查询结果:', userRes.statusCode, JSON.stringify(userRes.data))
          if (userRes.statusCode === 200 && userRes.data && userRes.data.length > 0) {
            tenant_id = userRes.data[0].tenant_id
          }
        } catch (e) {
          console.error('[Login] users查询异常:', e)
        }
      }

      const userInfo = {
        id: res.data.user.id,
        email: res.data.user.email,
        access_token: res.data.access_token,
        refresh_token: res.data.refresh_token,
        expires_at: res.data.expires_at,
        tenant_id: tenant_id,
      }

      // 持久化到本地
      uni.setStorageSync('userInfo', userInfo)

      uni.showToast({ title: '登录成功', icon: 'success' })

      // 根据 tenant_id 决定跳转：有 → 首页，无 → 绑定企业页
      setTimeout(() => {
        if (tenant_id) {
          uni.reLaunch({ url: '/pages/daily-log/index' })
        } else {
          uni.redirectTo({ url: '/pages/login/bind' })
        }
      }, 500)
    } else {
      // 登录失败
      const msg =
        (res.data && (res.data.error_description || res.data.msg || res.data.message)) ||
        `登录失败 (${res.statusCode})`
      uni.showToast({ title: msg, icon: 'none', duration: 3000 })
    }
  } catch (e) {
    console.error('登录请求异常：', e)
    uni.showToast({ title: '网络异常，请检查网络', icon: 'none' })
  } finally {
    loading.value = false
    uni.hideLoading()
  }
}
</script>

<style>
page {
  background-color: #f5f7fa;
}

.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: #f5f7fa;
  padding: 40rpx;
  box-sizing: border-box;
}

.login-card {
  width: 100%;
  background-color: #ffffff;
  border-radius: 24rpx;
  padding: 60rpx 48rpx;
  box-shadow: 0 8rpx 40rpx rgba(0, 0, 0, 0.06);
}

.header {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 56rpx;
}

.logo {
  width: 120rpx;
  height: 120rpx;
  margin-bottom: 20rpx;
}

.title {
  font-size: 44rpx;
  font-weight: 700;
  color: #303133;
}

.subtitle {
  font-size: 26rpx;
  color: #909399;
  margin-top: 8rpx;
}

.form {
  width: 100%;
}

.form-item {
  margin-bottom: 32rpx;
  position: relative;
}

.label {
  font-size: 28rpx;
  font-weight: 500;
  color: #606266;
  margin-bottom: 12rpx;
  display: block;
}

.input {
  width: 100%;
  height: 88rpx;
  font-size: 30rpx;
  color: #303133;
  background-color: #f5f7fa;
  border: 1rpx solid #e4e7ed;
  border-radius: 12rpx;
  padding: 0 24rpx;
  box-sizing: border-box;
}

.input:focus {
  border-color: #409eff;
}

.toggle-pwd {
  position: absolute;
  right: 24rpx;
  bottom: 24rpx;
  font-size: 24rpx;
  color: #409eff;
  padding: 8rpx;
}

.login-btn {
  width: 100%;
  height: 92rpx;
  line-height: 92rpx;
  background-color: #409eff;
  color: #ffffff;
  font-size: 34rpx;
  font-weight: 600;
  border-radius: 46rpx;
  border: none;
  margin-top: 16rpx;
  text-align: center;
}

.login-btn[disabled] {
  background-color: #a0cfff;
  color: #ffffff;
}
</style>
