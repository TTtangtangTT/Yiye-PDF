# 译页 · 英文论文 PDF 阅读器

在 PDF 里拖选英文，右侧就会显示中文译文。读到一个想核对的术语，选中中文，译页会在论文里高亮对应的英文。默认使用本地离线模型，也可以接入自己的 DeepSeek 或其他兼容接口。

**[下载译页 · Windows x64 便携版（约 111 MB）](https://github.com/TTtangtangTT/Yiye-PDF/releases/latest/download/Yiye-Windows-x64.zip)**　｜　[所有版本](https://github.com/TTtangtangTT/Yiye-PDF/releases)　｜　[完整使用说明](docs/使用说明.txt)

## 第一次使用

1. 下载 **Yiye-Windows-x64.zip**，右键选择「全部解压」。请保留解压后的整个文件夹。
2. 打开「译页」文件夹，双击 **译页.exe**。离线模型已随包提供，无需填写 API Key，也无需另装 Python 或 Node.js。
3. 在内置示例中拖选一段英文试读，或将自己的 PDF 拖入窗口。选中译文中的词语后，可以直接用原文旁的彩色圆点做标记。

下图中，选中译文里的「水位」，论文中对应的 **water level** 就会亮起。青色是临时对照，黄色是已保存的标注。

![选中中文“水位”时，PDF 正文中的 water level 同步高亮，旁边显示标注工具](docs/linked-reading.png)

## 阅读时常用的操作

| 想做什么 | 怎么操作 |
| --- | --- |
| 只翻译选中的一段 | 左键拖选英文。关闭「自动翻译」后，按 `T` 可手动翻译 |
| 核对术语或句子 | 在译文里拖选中文。自动匹配不准时，点「选择对应英文」手动定位 |
| 高亮或记笔记 | 在选区浮条里选择颜色或笔记，按 `H` 可使用当前颜色。右键点击已有高亮可编辑 |
| 撤销或重做标注 | 按 `Ctrl+Z` 撤销，按 `Ctrl+Y` 或 `Ctrl+Shift+Z` 重做 |
| 并排读两篇论文 | 将多份 PDF 拖入窗口，在标签间切换，点「拆分窗口」并排阅读 |
| 调整阅读区宽度 | 拖动 PDF 和译文栏之间的分隔线，双击恢复默认宽度 |
| 识别扫描件 | 点击「识别本页英文」，需要 Windows 英文 OCR 组件 |
| 保存阅读成果 | 点「导出」，另存带批注的 PDF 副本，或将标注、书签和翻译记录导出为 Markdown |

## 选择翻译模型

- **本地离线**使用 Helsinki-NLP 的 OPUS-MT 英译中模型（Argos Translate 1.9 英中模型包），通过 CTranslate2 在本机 CPU 上运行。可添加个人术语。长难句、公式和专业缩写建议对照原文核实。
- **DeepSeek** 可在右上角设置中选择「DeepSeek 官方 API」，填入自己的 API Key，点击「获取模型」，选好模型后保存。其他服务可选择「自定义接口 · OpenAI 兼容」。
- **切回离线**可点右下方的「切回离线」。已显示的译文会保留，点击「用本地重译」即可重新翻译当前选区。

使用在线模型时，译文请求会将所选文字、命中的术语和翻译提示发送给指定服务商，可能产生费用。只想做标注时，可以先关闭自动翻译。选中译文回看对应英文在本机完成，无需再次调用模型。

API Key 由 Windows 当前用户的数据保护机制加密。阅读记录和标注保存在 `%LOCALAPPDATA%\YiyeReader`，其中的文献片段和笔记未单独加密。

## 下载和启动问题

- 适用于 **Windows 10 / 11 x64**。请下载上方的便携版。GitHub 自动生成的 **Source code** 压缩包只包含仓库文件，缺少运行环境和离线模型。
- 如果启动失败，请先确认已完整解压，同目录的 DLL、`ui` 和 `engine` 均保留，并检查 .NET Framework 4.8 和 Microsoft Edge WebView2 运行时。离线引擎无法启动时，请检查 Microsoft Visual C++ 2015–2022 x64 运行库。
- 当前可执行文件未做数字签名。可在[版本发布页](https://github.com/TTtangtangTT/Yiye-PDF/releases/latest)核对下载包的 SHA-256。

## 反馈与建议

遇到 Bug、有使用问题或改进建议，欢迎发邮件到 **[xzf4725200685@gmail.com](mailto:xzf4725200685@gmail.com)**。

反馈问题时，请尽量说明译页版本、Windows 版本、操作步骤和实际现象。附图前请遮住 API Key、个人信息和未公开的论文内容。

<details>
<summary>源码、构建与第三方组件</summary>

仓库包含 Windows 宿主源码（`source`）、阅读和标注界面（`ui`）及离线翻译脚本（`engine`）。完整运行依赖随便携版发布。

要重新编译宿主程序，请将同版本便携包解压到单独的目录，合并仓库中的 `source`、`ui` 和 `engine` 文件，保留包内的 DLL、`ui/pdf`、`ui/lexicon.dat` 和离线引擎依赖。安装 .NET Framework 4.8 开发包与 Windows 10/11 SDK 后，在解压的「译页」目录中使用 PowerShell 运行 `.\source\build.ps1`。

第三方组件的来源与许可见 [licenses](licenses)、[离线引擎说明](engine/THIRD-PARTY.txt) 和便携包内的许可文件。

</details>
