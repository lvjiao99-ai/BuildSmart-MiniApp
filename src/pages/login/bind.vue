<template>
  <view class="bind-page">
    <view class="bind-card">
      <!-- 标题 -->
      <view class="header">
        <text class="icon">🏢</text>
        <text class="title">绑定企业</text>
        <text class="subtitle">请输入企业邀请码完成绑定</text>
      </view>

      <!-- 表单 -->
      <view class="form">
        <view class="form-item">
          <text class="label">邀请码</text>
          <input
            class="input"
            type="text"
            v-model="inviteCode"
            placeholder="请输入企业邀请码"
            placeholder-style="color: #c0c4cc"
            :disabled="loading"
            maxlength="32"
          />
        </view>

        <button class="bind-btn" :disabled="loading" @tap="handleBind">
          {{ loading ? '绑定中...' : '绑定企业' }}
        </button>
      </view>

      <!-- 提示 -->
      <view class="tips">
        <text class="tips-text">邀请码由企业管理员发放，绑定后即可开始使用施工日志功能</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@/config/supabase.js'

const inviteCode = ref('')
const loading = ref(false)

/**
 * 绑定企业逻辑
 * 1. 用邀请码查 tenants 表获取企业 ID
 * 2. 调用 Supabase Auth REST API（等价于 supabase.auth.updateUser）写入 tenant_id
 * 3. 更新本地 userInfo 缓存
 * 4. 跳转首页
 */
const handleBind = async () => {
  if (!inviteCode.value.trim()) {
    uni.showToast({ title: '请输入邀请码', icon: 'none' })
    return
  }

  loading.value = true
  uni.showLoading({ title: '绑定中...' })

  try {
    // 从本地缓存获取当前用户的 access_token
    const userInfo = uni.getStorageSync('userInfo')
    if (!userInfo || !userInfo.access_token) {
      uni.showToast({ title: '登录已过期，请重新登录', icon: 'none' })
      setTimeout(() => {
        uni.reLaunch({ url: '/pages/login/index' })
      }, 1500)
      return
    }

    // ① 用邀请码查询 tenants 表
    const tenantRes = await new Promise((resolve, reject) => {
      uni.request({
        url: `${SUPABASE_URL}/rest/v1/tenants`,
        method: 'GET',
        header: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${userInfo.access_token}`,
          'Content-Type': 'application/json',
        },
        data: {
          select: 'id,name',
          invite_code: `eq.${inviteCode.value.trim()}`,
        },
        success: (r) => resolve(r),
        fail: (err) => reject(err),
      })
    })

    if (tenantRes.statusCode !== 200 || !tenantRes.data || tenantRes.data.length === 0) {
      uni.showToast({ title: '邀请码无效，请核实后重试', icon: 'none', duration: 2500 })
      return
    }

    const tenant = tenantRes.data[0]
    const tenantId = tenant.id
    const tenantName = tenant.name || ''

    console.log('[Bind] 查询到企业:', tenantId, tenantName)

    // ② 调用 Supabase Auth updateUser REST API，将 tenant_id 写入 user_metadata
    const updateRes = await new Promise((resolve, reject) => {
      uni.request({
        url: `${SUPABASE_URL}/auth/v1/user`,
        method: 'PUT',
        timeout: 15000,
        header: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${userInfo.access_token}`,
          'Content-Type': 'application/json',
        },
        data: JSON.stringify({
          data: { tenant_id: tenantId },
        }),
        success: (r) => resolve(r),
        fail: (err) => reject(err),
      })
    })

    if (updateRes.statusCode !== 200) {
      const msg =
        (updateRes.data && (updateRes.data.msg || updateRes.data.message)) ||
        `更新用户信息失败 (${updateRes.statusCode})`
      console.error('[Bind] updateUser 失败:', updateRes.statusCode, updateRes.data)
      uni.showToast({ title: msg, icon: 'none', duration: 3000 })
      return
    }

    console.log('[Bind] updateUser 成功，tenant_id 已写入 user_metadata')

    // ③ 同步更新 users 表的 tenant_id（登录页回退查询依赖此字段）
    try {
      await new Promise((resolve, reject) => {
        uni.request({
          url: `${SUPABASE_URL}/rest/v1/users?id=eq.${userInfo.id}`,
          method: 'PATCH',
          header: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${userInfo.access_token}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal',
          },
          data: JSON.stringify({ tenant_id: tenantId }),
          success: (r) => resolve(r),
          fail: (err) => reject(err),
        })
      })
      console.log('[Bind] users 表 tenant_id 更新成功')
    } catch (e) {
      // users 表更新失败不影响主流程，仅记录
      console.warn('[Bind] users 表更新异常（不影响绑定）:', e)
    }

    // ④ 更新本地缓存
    userInfo.tenant_id = tenantId
    uni.setStorageSync('userInfo', userInfo)

    uni.showToast({ title: '绑定成功', icon: 'success' })

    // ⑤ 跳转首页
    setTimeout(() => {
      uni.reLaunch({ url: '/pages/daily-log/index' })
    }, 1000)
  } catch (e) {
    console.error('[Bind] 绑定异常:', e)
    uni.showToast({ title: '网络异常，请重试', icon: 'none' })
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

.bind-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: #f5f7fa;
  padding: 40rpx;
  box-sizing: border-box;
}

.bind-card {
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

.icon {
  font-size: 80rpx;
  margin-bottom: 16rpx;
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

.bind-btn {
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

.bind-btn[disabled] {
  background-color: #a0cfff;
  color: #ffffff;
}

.tips {
  margin-top: 40rpx;
  text-align: center;
}

.tips-text {
  font-size: 24rpx;
  color: #c0c4cc;
  line-height: 1.6;
}
</style>
