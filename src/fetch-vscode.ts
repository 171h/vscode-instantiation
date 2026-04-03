import fs from 'node:fs'
import path from 'node:path'

const REPO = 'microsoft/vscode'
const BRANCH = 'main'
const BASE_COMMON_PATH = 'src/vs/base/common'
const INSTANTIATION_PATH = 'src/vs/platform/instantiation'
const NLS_PATH = 'src/vs/nls.ts'

const SRC_DIR = path.resolve(import.meta.dirname, '.')
const COMMON_DIR = path.join(SRC_DIR, 'common')
const INSTANTIATION_DIR = path.join(SRC_DIR, 'instantiation')

async function fetchGitHubTree(treePath: string): Promise<Array<{ path: string, type: string, url: string }>> {
  const apiUrl = `https://api.github.com/repos/${REPO}/contents/${treePath}?ref=${BRANCH}`
  const res = await fetch(apiUrl, {
    headers: {
      Accept: 'application/vnd.github.v3+json',
      ...(process.env.GITHUB_TOKEN ? { Authorization: `token ${process.env.GITHUB_TOKEN}` } : {}),
    },
  })
  if (!res.ok) {
    throw new Error(`Failed to fetch ${apiUrl}: ${res.status} ${res.statusText}`)
  }
  return res.json() as any
}

async function fetchFileContent(filePath: string): Promise<string> {
  const url = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${filePath}`
  const res = await fetch(url, {
    headers: {
      ...(process.env.GITHUB_TOKEN ? { Authorization: `token ${process.env.GITHUB_TOKEN}` } : {}),
    },
  })
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`)
  }
  return res.text()
}

async function fetchDirectoryRecursive(remotePath: string, rootPath?: string): Promise<Array<{ remotePath: string, relativePath: string }>> {
  const effectiveRoot = rootPath ?? remotePath
  const entries = await fetchGitHubTree(remotePath)
  const files: Array<{ remotePath: string, relativePath: string }> = []

  for (const entry of entries) {
    if (entry.type === 'file') {
      const relativePath = entry.path.slice(effectiveRoot.length + 1)
      files.push({ remotePath: entry.path, relativePath })
    }
    else if (entry.type === 'dir') {
      const subFiles = await fetchDirectoryRecursive(entry.path, effectiveRoot)
      files.push(...subFiles)
    }
  }

  return files
}

async function downloadFiles(remotePath: string, localDir: string): Promise<void> {
  console.log(`\n📦 Fetching file list from ${remotePath}...`)
  const files = await fetchDirectoryRecursive(remotePath)
  console.log(`   Found ${files.length} files`)

  const CONCURRENCY = 10
  let downloaded = 0

  for (let i = 0; i < files.length; i += CONCURRENCY) {
    const batch = files.slice(i, i + CONCURRENCY)
    await Promise.all(batch.map(async (file) => {
      const content = await fetchFileContent(file.remotePath)
      const localPath = path.join(localDir, file.relativePath)
      fs.mkdirSync(path.dirname(localPath), { recursive: true })
      fs.writeFileSync(localPath, content, 'utf-8')
      downloaded++
      process.stdout.write(`\r   Downloaded ${downloaded}/${files.length}`)
    }))
  }
  console.log('')
}

function cleanDirectories(): void {
  console.log('🧹 Cleaning existing directories...')
  if (fs.existsSync(COMMON_DIR)) {
    fs.rmSync(COMMON_DIR, { recursive: true })
  }
  if (fs.existsSync(INSTANTIATION_DIR)) {
    fs.rmSync(INSTANTIATION_DIR, { recursive: true })
  }
  fs.mkdirSync(COMMON_DIR, { recursive: true })
  fs.mkdirSync(INSTANTIATION_DIR, { recursive: true })
}

async function downloadNls(): Promise<void> {
  console.log(`\n📦 Fetching nls.ts...`)
  const nlsContent = await fetchFileContent(NLS_PATH)
  fs.writeFileSync(path.join(SRC_DIR, 'nls.ts'), nlsContent, 'utf-8')
  console.log(`   Written nls.ts`)
}

async function main(): Promise<void> {
  console.log('🚀 Fetching VS Code source code...')
  console.log(`   Repository: ${REPO}`)
  console.log(`   Branch: ${BRANCH}`)

  // Step 1: Clean existing directories
  cleanDirectories()

  // Step 2: Download base/common files
  await downloadFiles(BASE_COMMON_PATH, COMMON_DIR)

  // Step 3: Download instantiation files
  await downloadFiles(INSTANTIATION_PATH, INSTANTIATION_DIR)

  // Step 4: Download nls.ts
  await downloadNls()

  console.log('\n✅ Done! VS Code source code has been downloaded.')
  console.log('   Run `pnpm run fix:vscode` to process the downloaded files.')
}

main().catch((err) => {
  console.error('❌ Error:', err)
  process.exit(1)
})
