---
layout: page
title: 照片墙
description: shellRaining 收藏的游戏画面、动画和插画，附上收藏日期和当时的感想。点击图片可以查看大图。
---

<script setup>
import { photos } from './data'
</script>

<PhotoGrid :photos="photos" />
