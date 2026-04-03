# Prompt Design

这个仓库的源码其实是我从 [vscode源码](https://github.com/microsoft/vscode) 中抽离出来的，我除了调整一下lint格式，并没有做任何改动，甚至连注释都没有删除，但是这是我手动复制粘贴的，但是我现在想写一个自动化的脚本来抽离这个依赖注入框架，来保证它和vscode源码中的版本保持一致，下面是我设计的这个脚本的prompt：

1. 在 `src/fetch-vscode.ts` 中编写相关脚本代码，当我运行 `pnpm fetch:vscode` 的时候，脚本会自动从vscode的github仓库中下载最新的源码。
2. 将 `https://github.com/microsoft/vscode/tree/main/src/vs/base/common` 目录下的源码放到 `src` 目录下。
3. 将 `https://github.com/microsoft/vscode/tree/main/src/vs/platform/instantiation` 目录下的源码放到 `src` 目录下。
4. 更新 `src/instantiation` 中代码的 import 路径，相关的路径应该改为 `../../common`。
5. 去除vscode源码中 import 路径中最后的 `.js` 后缀。
6. 更新 `src/index.ts` 中的导出路径，将 `src/instantiation`、`src/common` 中的模块都导出。

---

继续完善这个脚本的功能：
1. vscode中的单元测试都替换成 vitest。
2. 现在 `src/index.ts` 中的导出路径有点问题，现在全部使用默认导出，会有一些导出冲突，我觉得使用 `包名/模块名` 的方式来导出会更好一些，这样就不会有冲突了，其他包如果想使用这个包中的 `InstantiationService` 可以通过 `import { InstantiationService } from 'vscode-instantiation/instantiation'` 来导入，这样就不会有冲突了。
3. `fetch-vscode.ts` 脚本中有一些没用到的方法，是不是可以清理掉了。

---

我觉得可以把fetch-vscode.ts整体分两步执行：
1. `pnpm run fetch:vscode` 从vscode的github仓库中下载最新的源码，并且把相关的源码放到 `src` 目录下。
2. `pnpm run fix:vscode` 对下载下来的源码进行处理，更新 import 路径，去除 .js 后缀，替换单元测试框架，生成 index.ts 和 subpath exports等非下载的其他全部的功能都放在这一步中执行，这样就可以把下载和处理分开了，处理的功能也更清晰了。
3. 最后你要执行一下单元测试，全部所有单元测试都通过了才算完成了这个功能的开发。
