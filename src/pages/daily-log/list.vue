<template>
  <view class="container">
    <!-- 下拉刷新提示 -->
    <view class="refresh-tip" v-if="refreshing">
      <text class="refresh-text">刷新中...</text>
    </view>

    <!-- 日志列表 -->
    <view class="log-list" v-if="logs.length > 0">
      <view class="log-card" v-for="(item, idx) in logs" :key="item.id || idx">
        <!-- 卡片头部：日期 + 天气 -->
        <view class="card-header">
          <text class="card-date">{{ item.log_date }}</text>
          <text class="card-weather" v-if="item.weather">{{ item.weather }}</text>
        </view>

        <!-- 所属项目 -->
        <text class="card-project" v-if="item.project_name">🏗️ {{ item.project_name }}</text>

        <!-- 卡片主体：内容 -->
        <text class="card-content">{{ item.content }}</text>

        <!-- 卡片图片区 -->
        <view class="card-photos" v-if="getPhotoList(item.photo_urls).length > 0">
          <view class="photo-wrapper" v-for="(url, imgIdx) in getPhotoList(item.photo_urls).slice(0, 3)" :key="imgIdx">
            <image
              :src="url"
              mode="aspectFill"
              class="card-photo"
              @tap="previewPhoto(getPhotoList(item.photo_urls), imgIdx)"
            />
            <!-- 超过3张时，最后一张显示+N遮罩 -->
            <view
              class="photo-more"
              v-if="imgIdx === 2 && getPhotoList(item.photo_urls).length > 3"
              @tap="previewPhoto(getPhotoList(item.photo_urls), imgIdx)"
            >
              <text class="photo-more-text">+{{ getPhotoList(item.photo_urls).length - 3 }}</text>
            </view>
          </view>
        </view>
      </view>
    </view>

    <!-- 空状态 -->
    <view class="empty-state" v-if="logs.length === 0 && !loading">
      <text class="empty-icon">📋</text>
      <text class="empty-text">暂无日志记录</text>
      <text class="empty-hint">提交施工日志后将在此显示</text>
    </view>

    <!-- 加载中 -->
    <view class="loading-state" v-if="loading">
      <text class="loading-text">加载中...</text>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@/config/supabase.js'

const logs = ref([])
const loading = ref(false)
const refreshing = ref(false)

// 解析 photo_urls 为 URL 数组
const getPhotoList = (photoUrls) => {
  if (!photoUrls) return []
  try {
    const arr = typeof photoUrls === 'string' ? JSON.parse(photoUrls) : photoUrls
    return Array.isArray(arr) ? arr : []
  } catch (e) {
    console.warn('[getPhotoList] 解析失败:', e)
    return []
  }
}

// 预览图片
const previewPhoto = (urls, index) => {
  uni.previewImage({
    current: urls[index],
    urls: urls
  })
}

// 查询日志列表
const fetchLogs = async () => {
  loading.value = true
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
          select: '*',
          order: 'log_date.desc',
          limit: 100,
        },
        success: resolve,
        fail: reject,
      })
    })

    if (res.statusCode === 200 && Array.isArray(res.data)) {
      logs.value = res.data
    } else {
      console.error('加载日志列表失败：', res.statusCode, res.data)
      uni.showToast({ title: '加载失败', icon: 'none' })
    }
  } catch (e) {
    console.error('加载日志列表异常：', e)
    uni.showToast({ title: '网络异常', icon: 'none' })
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

// 页面每次显示时刷新数据
onShow(() => {
  fetchLogs()
})

// 下拉刷新
onPullDownRefresh(() => {
  fetchLogs().finally(() => {
    uni.stopPullDownRefresh()
  })
})
</script>

<style>
page {
  background-color: #f5f7fa;
}

.container {
  min-height: 100vh;
  background-color: #f5f7fa;
  padding: 24rpx;
  box-sizing: border-box;
}

/* 刷新提示 */
.refresh-tip {
  text-align: center;
  padding: 16rpx 0;
}

.refresh-text {
  font-size: 24rpx;
  color: #909399;
}

/* 日志列表 */
.log-list {
  padding-bottom: 40rpx;
}

/* 日志卡片 */
.log-card {
  background-color: #ffffff;
  border-radius: 16rpx;
  padding: 28rpx;
  margin-bottom: 20rpx;
  box-shadow: 0 2rpx 12rpx rgba(0, 0, 0, 0.04);
}

/* 卡片头部 */
.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16rpx;
}

.card-date {
  font-size: 32rpx;
  font-weight: 600;
  color: #303133;
}

.card-weather {
  font-size: 24rpx;
  color: #909399;
  background-color: #f4f4f5;
  padding: 4rpx 16rpx;
  border-radius: 20rpx;
}

/* 所属项目 */
.card-project {
  font-size: 26rpx;
  color: #909399;
  margin-bottom: 12rpx;
  display: block;
}

/* 卡片内容 */
.card-content {
  font-size: 28rpx;
  color: #606266;
  line-height: 1.6;
  margin-bottom: 16rpx;
  word-break: break-all;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
  overflow: hidden;
}

/* 卡片图片区 */
.card-photos {
  display: flex;
  flex-wrap: wrap;
}

.photo-wrapper {
  position: relative;
  margin-right: 10rpx;
  margin-bottom: 10rpx;
}

.card-photo {
  width: 160rpx;
  height: 160rpx;
  border-radius: 8rpx;
}

/* 图片+N遮罩 */
.photo-more {
  position: absolute;
  top: 0;
  left: 0;
  width: 160rpx;
  height: 160rpx;
  background-color: rgba(0, 0, 0, 0.5);
  border-radius: 8rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

.photo-more-text {
  font-size: 32rpx;
  color: #ffffff;
  font-weight: 600;
}

/* 空状态 */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding-top: 240rpx;
}

.empty-icon {
  font-size: 80rpx;
  margin-bottom: 24rpx;
}

.empty-text {
  font-size: 32rpx;
  color: #909399;
  margin-bottom: 12rpx;
}

.empty-hint {
  font-size: 26rpx;
  color: #c0c4cc;
}

/* 加载中 */
.loading-state {
  text-align: center;
  padding: 80rpx 0;
}

.loading-text {
  font-size: 28rpx;
  color: #909399;
}
</style>
