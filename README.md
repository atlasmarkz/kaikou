# 开口 Kaikou

免费学习 35 门语言的网站，中英双语界面，不用注册，学过的语言离线也能打开。

**打开网站：https://atlasmarkz.github.io/kaikou/**

A free site for learning 35 languages by talking, with branching conversations, a Chinese or English interface, no account, and offline use.

## 内容

- **互动对话是主线。** 每一站从对话开始，也用对话收尾。剧情对话有多种走向和结局，你怎么回答，故事就怎么走。同一段可以做三遍：跟着说、自己拼、自由说（打字或开口）。对话是事先写好的分支，不需要 AI 接口，也不收费。
- 14 门完整课程，每门 24 站（10 段剧情、24 个话题、240 个词、144 个句子、8 段听力对话、发音表、语法）：英、中、粤、日、韩、法、德、西、意、葡、俄、阿拉伯、泰、越南语。
- 21 门入门课程，每门 5 站、3 段剧情：荷兰、瑞典、挪威、丹麦、芬兰、波兰、捷克、乌克兰、希腊、匈牙利、罗马尼亚、土耳其、希伯来、波斯、印地、孟加拉、印尼、菲律宾、斯瓦希里、拉丁语和世界语。
- “看与听”：每门语言的当地影视和学习网站，标了难度和看法。都是外部链接，优先电视台和正版平台。
- 配对、拼句、听写、跟读等练习，用 FSRS 间隔重复安排复习。
- 字母测验、描写练习、语法、可搜索的词句本，以及 35 种语言的对照表。

课程内容由 AI 编写，经程序校验，**没有经过母语者审校**。发现错误请提 issue，或直接修改 `content/` 里对应的文本文件。

部分语言的朗读是用 AI 语音模型 [VoxCPM2](https://huggingface.co/openbmb/VoxCPM2)（Apache-2.0）预先生成的，**不是真人录音**。其余语言使用设备自带的语音，部分设备缺少部分语言。学习进度只存在浏览器里，可以在“我的”页面备份和导入。

## 开发

需要 Node 24 或更高版本。

```bash
npm install
npm run dev
npm test
npm run build
```

- `content/curriculum.txt`：所有语言共用的概念大纲（中文 | 英文）。
- `content/langs/<代码>.txt`：每门语言一个文件，与大纲逐条对齐。
- `content/scenes.txt`：对话的分支和结局，台词在各语言文件的 `@@talk` 部分。
- `content/resources.txt`：影视和学习网站。
- `public/audio/<代码>/`：录音，文件名由文字算出。`scripts/voice-list.ts` 列出需要录音的文字，`scripts/audio-index.ts` 找出缺的；录音不到 97% 的语言会继续用设备语音。
- `voice/`：在 Google Colab 的显卡上录音，用官方的 [colab 命令行](https://github.com/googlecolab/google-colab-cli)。先 `colab new -s kaikou --gpu T4`，在上面按 `voice/requirements.txt` 建一个 Python 3.12 环境，再运行 `voice/record.py --out /content/out --save /content/save`，每门语言得到一个压缩包。`voice/list.json.gz` 是当时要录的句子。
- `scripts/fonts.py`：按网站用到的字裁剪字体。改了中文或日文内容后需要重跑，漏字时测试会失败。字体都是 SIL OFL 许可。
- `scripts/build-content.ts`：解析、注音、校验，生成 `src/generated/`。条目数量、文字种类或重音不对时构建会失败。
- `src/lib/`：练习生成、答案判断、复习算法、进度；`src/pages/` 和 `src/components/`：界面。
- `tests/browser/student.js`：在浏览器里自动答题、自动聊完整段对话的脚本。

推送到 `main` 后，GitHub Actions 会测试、构建并发布到 GitHub Pages。

设计说明见 [docs/design.md](docs/design.md)。
