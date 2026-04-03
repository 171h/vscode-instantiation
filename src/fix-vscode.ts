import fs from 'node:fs'
import path from 'node:path'

const ROOT_DIR = path.resolve(import.meta.dirname, '..')
const SRC_DIR = path.resolve(import.meta.dirname, '.')
const COMMON_DIR = path.join(SRC_DIR, 'common')
const INSTANTIATION_DIR = path.join(SRC_DIR, 'instantiation')
const PACKAGE_JSON_PATH = path.join(ROOT_DIR, 'package.json')
const BUILD_CONFIG_PATH = path.join(ROOT_DIR, 'build.config.ts')

function fixImportPaths(content: string, context: 'common' | 'instantiation'): string {
  // Fix all import/export paths: remove .js suffix
  let result = content.replace(
    /(from\s+['"])([^'"]+)(\.js)(['"])/g,
    '$1$2$4',
  )
  result = result.replace(
    /(import\s*\(\s*['"])([^'"]+)(\.js)(['"])/g,
    '$1$2$4',
  )

  if (context === 'instantiation') {
    // Fix paths from instantiation/common/ to base/common/
    // Original: '../../../base/common/xxx' -> '../../common/xxx'
    result = result.replace(
      /(from\s+['"])\.\.\/\.\.\/\.\.\/base\/common\//g,
      '$1../../common/',
    )
    result = result.replace(
      /(import\s*\(\s*['"])\.\.\/\.\.\/\.\.\/base\/common\//g,
      '$1../../common/',
    )

    // Fix paths from instantiation/test/ to base/common/
    // test/common/ files: '../../../../base/common/xxx' -> '../../../common/xxx'
    result = result.replace(
      /(from\s+['"])\.\.\/\.\.\/\.\.\/\.\.\/base\/common\//g,
      '$1../../../common/',
    )
    result = result.replace(
      /(import\s*\(\s*['"])\.\.\/\.\.\/\.\.\/\.\.\/base\/common\//g,
      '$1../../../common/',
    )

    // Fix nls imports from instantiation
    // '../../../../nls' -> '../../../nls'  (for test/common/ files)
    result = result.replace(
      /(from\s+['"])\.\.\/\.\.\/\.\.\/\.\.\/nls(['"])/g,
      '$1../../../nls$2',
    )
  }

  if (context === 'common') {
    // Fix nls imports from common/
    // Original: '../../nls' (from src/vs/base/common/ to src/vs/nls.ts) -> '../nls'
    result = result.replace(
      /(from\s+['"])\.\.\/\.\.\/nls(['"])/g,
      '$1../nls$2',
    )
    result = result.replace(
      /(import\s*\(\s*['"])\.\.\/\.\.\/nls(['"])/g,
      '$1../nls$2',
    )
    // For subdirectories under common/ (e.g., common/observableInternal/)
    // '../../../nls' -> '../../nls'
    result = result.replace(
      /(from\s+['"])\.\.\/\.\.\/\.\.\/nls(['"])/g,
      '$1../../nls$2',
    )
    result = result.replace(
      /(import\s*\(\s*['"])\.\.\/\.\.\/\.\.\/nls(['"])/g,
      '$1../../nls$2',
    )
  }

  return result
}

function fixNlsFile(): void {
  console.log('🔧 Fixing nls.ts imports...')
  const nlsPath = path.join(SRC_DIR, 'nls.ts')
  if (!fs.existsSync(nlsPath))
    return

  let content = fs.readFileSync(nlsPath, 'utf-8')
  content = content.replace(
    /(from\s+['"])([^'"]+)(\.js)(['"])/g,
    '$1$2$4',
  )
  content = content.replace(
    /(import\s*\(\s*['"])([^'"]+)(\.js)(['"])/g,
    '$1$2$4',
  )
  fs.writeFileSync(nlsPath, content, 'utf-8')
}

function convertTestsToVitest(content: string): string {
  let result = content

  // Remove ensureNoDisposablesAreLeakedInTestSuite import line
  result = result.replace(
    /import\s*\{[^}]*ensureNoDisposablesAreLeakedInTestSuite[^}]*\}\s*from\s*['"][^'"]+['"];?\n?/g,
    '',
  )

  // Remove ensureNoDisposablesAreLeakedInTestSuite() call
  result = result.replace(
    /\s*ensureNoDisposablesAreLeakedInTestSuite\(\);?\n?/g,
    '\n',
  )

  // Replace suite() -> describe()
  result = result.replace(/\bsuite\(/g, 'describe(')

  // Replace test('...' or test("...' -> it('...' (only mocha test declarations with string argument)
  result = result.replace(/\btest\(\s*(['"`])/g, 'it($1')

  // Replace setup( -> beforeEach(
  result = result.replace(/\bsetup\(/g, 'beforeEach(')

  // Replace teardown( -> afterEach(
  result = result.replace(/\bteardown\(/g, 'afterEach(')

  // Collect needed vitest imports
  const vitestImports: string[] = []
  if (result.includes('describe('))
    vitestImports.push('describe')
  if (result.includes('it('))
    vitestImports.push('it')
  if (result.includes('beforeEach('))
    vitestImports.push('beforeEach')
  if (result.includes('afterEach('))
    vitestImports.push('afterEach')

  if (vitestImports.length > 0) {
    const vitestImportLine = `import { ${vitestImports.join(', ')} } from 'vitest';\n`

    // Insert after the copyright comment block if present, otherwise at the top
    const copyrightEnd = result.indexOf('*--------------------------------------------------------------------------------------------*/\n')
    if (copyrightEnd !== -1) {
      const insertPos = copyrightEnd + '*--------------------------------------------------------------------------------------------*/\n'.length
      result = result.slice(0, insertPos) + vitestImportLine + result.slice(insertPos)
    }
    else {
      result = vitestImportLine + result
    }
  }

  return result
}

function processFiles(dir: string, context: 'common' | 'instantiation'): void {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      processFiles(fullPath, context)
    }
    else if (entry.name.endsWith('.ts') || entry.name.endsWith('.d.ts')) {
      let content = fs.readFileSync(fullPath, 'utf-8')
      content = fixImportPaths(content, context)

      // Convert test files to vitest
      if (entry.name.endsWith('.test.ts')) {
        content = convertTestsToVitest(content)
      }

      fs.writeFileSync(fullPath, content, 'utf-8')
    }
  }
}

function generateIndexTs(): void {
  console.log('📝 Generating src/index.ts...')

  const exports: string[] = []

  // Export from instantiation/common/ only
  const instantiationCommonDir = path.join(INSTANTIATION_DIR, 'common')
  if (fs.existsSync(instantiationCommonDir)) {
    const files = fs.readdirSync(instantiationCommonDir).filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts'))
    for (const file of files.sort()) {
      const moduleName = file.replace(/\.ts$/, '')
      exports.push(`export * from './instantiation/common/${moduleName}'`)
    }
  }

  const content = `${exports.join('\n')}\n`
  fs.writeFileSync(path.join(SRC_DIR, 'index.ts'), content, 'utf-8')
  console.log(`   Generated ${exports.length} exports in index.ts (instantiation only)`)
}

function generateSubpathExports(): void {
  console.log('📝 Generating subpath exports...')

  // Read current package.json
  const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, 'utf-8'))

  const exports: Record<string, string> = {
    '.': './dist/index.mjs',
    './package.json': './package.json',
  }

  const buildEntries: string[] = ['src/index']

  // Generate entry files and exports for instantiation/common/ modules
  const instantiationCommonDir = path.join(INSTANTIATION_DIR, 'common')
  if (fs.existsSync(instantiationCommonDir)) {
    const files = fs.readdirSync(instantiationCommonDir).filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts'))
    for (const file of files.sort()) {
      const moduleName = file.replace(/\.ts$/, '')
      exports[`./instantiation/${moduleName}`] = `./dist/instantiation/${moduleName}.mjs`
      // Create entry file: src/instantiation/<moduleName>.ts
      const entryPath = path.join(INSTANTIATION_DIR, `${moduleName}.ts`)
      fs.writeFileSync(entryPath, `export * from './common/${moduleName}'\n`, 'utf-8')
      buildEntries.push(`src/instantiation/${moduleName}`)
    }
  }

  // Generate entry files and exports for common/ modules (top-level .ts only)
  if (fs.existsSync(COMMON_DIR)) {
    const files = fs.readdirSync(COMMON_DIR).filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts'))
    for (const file of files.sort()) {
      const moduleName = file.replace(/\.ts$/, '')
      exports[`./common/${moduleName}`] = `./dist/common/${moduleName}.mjs`
      buildEntries.push(`src/common/${moduleName}`)
    }
  }

  // Update package.json exports
  pkg.exports = exports
  fs.writeFileSync(PACKAGE_JSON_PATH, `${JSON.stringify(pkg, null, 2)}\n`, 'utf-8')
  console.log(`   Updated package.json with ${Object.keys(exports).length} export paths`)

  // Update build.config.ts
  const buildConfig = `import { defineBuildConfig } from 'unbuild'

export default defineBuildConfig({
  entries: [
${buildEntries.map(e => `    '${e}',`).join('\n')}
  ],
  declaration: 'node16',
  clean: true,
  rollup: {
    inlineDependencies: [
      '@antfu/utils',
    ],
  },
})
`
  fs.writeFileSync(BUILD_CONFIG_PATH, buildConfig, 'utf-8')
  console.log(`   Updated build.config.ts with ${buildEntries.length} entries`)
}

function main(): void {
  console.log('🔧 Processing VS Code source code...\n')

  // Step 1: Fix nls.ts
  fixNlsFile()

  // Step 2: Fix import paths in common/ files
  console.log('🔧 Fixing import paths in common/...')
  processFiles(COMMON_DIR, 'common')

  // Step 3: Fix import paths in instantiation/ files
  console.log('🔧 Fixing import paths in instantiation/...')
  processFiles(INSTANTIATION_DIR, 'instantiation')

  // Step 4: Generate index.ts (instantiation exports only)
  generateIndexTs()

  // Step 5: Generate subpath exports in package.json and build.config.ts
  generateSubpathExports()

  console.log('\n✅ Done! VS Code source code has been processed.')
}

main()
