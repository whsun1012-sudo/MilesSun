# GBA 3D 赛车游戏实施计划

## 目标
在 GBA 模拟器（mGBA 等）中可正常游玩的 3D 赛车游戏 `.gba` ROM，包含流畅 Mode 7 伪 3D 渲染、原创芯片音乐与音效。

## 目标平台
- 主机: Linux x86_64 构建
- 工具链: arm-none-eabi-gcc 13（裸机，无 OS）
- 目标: Game Boy Advance（THUMB/ARM，EWRAM/VRAM 限制）
- 验证: mGBA（可用则运行），其次 ROM 头部校验

## 渲染方案
- 显示模式: Mode 1（BG0 文字 HUD + BG2 仿射）
- BG2 为 256 色仿射地图，按扫描线写 BG2X/BG2Y/BG2PA..PD 实现透视 + 弯道 + 高度的伪 3D 路面
- 车辆/对手: 硬件 OBJ 精灵，按 z 排序绘制，距离缩放尺寸
- 天空与远景: 画面顶部直接清屏色 / 简单渐变
- 性能: 定点 16.16 / 8.8，查表 sin/cos，无每帧动态分配；目标 60fps

## 玩法
- 一条闭环赛道（数据: 段列表，含曲率、高度、路肩标志）
- 玩家车 + 3 AI，3 圈，名次 + 计时 + 最快圈
- 方向键转向，A 加速，B 刹车/倒车，Start 暂停，Select 重开
- 草地减速、碰撞反弹、起跑线检测、倒计时 3-2-1-GO

## 音频
- 使用 GBA 内置 PSG 声道（SOUND1/2 方波、SOUND3 波、SOUND4 噪声）自写轻量音序器
- 原创循环芯片音乐（多声部）
- 音效: 引擎声（方波频率随速度）、碰撞（噪声）、倒计时（短音）、冲线（琶音）
- 避免外部音频工具依赖，工程自包含

## 工程结构
```
gbacar/
  src/        游戏源码（C）
  gba/        gba 寄存器头与运行时（crt0/ld）
  lib/         vendored libtonc 子集（如需要）
  assets/     美术/数据（若有）
  Makefile    构建脚本
  README.md   操作说明
```

## 构建产物
- `gbacar.gba`：可运行 ROM
- `gbacar.elf` / `.map`：调试用

## 验证清单
1. arm-none-eabi-gcc 编译通过，无错误
2. 生成 .gba 并通过 GBA 头部 logo/checksum 校验
3. mGBA 中能进入标题、倒计时、比赛；输入响应正常
4. 60fps 运行（无明显卡顿）
5. 音乐与音效在模拟器中发声
