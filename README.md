# 开口 Kaikou

免费学习 35 门语言的网站，中英双语界面，不用注册，学过的语言离线也能打开。

**打开网站：https://atlasmarkz.github.io/kaikou/**

A free site for learning 35 languages, with a Chinese or English interface, no account, and offline use.

## 内容

- 13 门完整课程，每门 24 个单元（240 个词、144 个句子、8 段对话、发音表、语法）：英、中、日、韩、法、德、西、意、葡、俄、阿拉伯、泰、越南语。
- 22 门入门课程，每门 5 个单元：粤、荷兰、瑞典、挪威、丹麦、芬兰、波兰、捷克、乌克兰、希腊、匈牙利、罗马尼亚、土耳其、希伯来、波斯、印地、孟加拉、印尼、菲律宾、斯瓦希里、拉丁语和世界语。
- 选义、选词、看图、听辨、配对、拼句、填空、拼写和跟读等练习，答错的题会在同一课里回来。
- 用 FSRS 间隔重复安排复习。
- 字母测验、描写练习、语法、分角色对话、可搜索的词句本，以及 35 种语言的对照表。

课程内容由 AI 编写，经程序校验，**没有经过母语者审校**。发现错误请提 issue，或直接修改 `content/langs/` 里对应的文本文件。

朗读使用设备自带的语音，部分设备缺少部分语言。学习进度只存在浏览器里，可以在“我的”页面备份和导入。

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
- `scripts/build-content.ts`：解析、注音、校验，生成 `src/generated/`。条目数量、文字种类或重音不对时构建会失败。
- `src/lib/`：练习生成、答案判断、复习算法、进度；`src/pages/` 和 `src/components/`：界面。
- `tests/browser/student.js`：在浏览器里自动答题走完课程的脚本。

推送到 `main` 后，GitHub Actions 会测试、构建并发布到 GitHub Pages。

设计说明见 [docs/design.md](docs/design.md)。
