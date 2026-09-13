const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = require('node:path').resolve(__dirname, '../../..', 'vectoplan-bigdata/services');
const uploader = fs.readFileSync(root + '/vectoplan-geoserver-orchestrator/static/js/admin-dashboard.js', 'utf8');
const detail = fs.readFileSync(root + '/vectoplan-data-dashboard/static/dashboard/js/detail.js', 'utf8');
const controls = Object.fromEntries(['projectOverview', 'projectSelect', 'projectCatalogState'].map(key => [key, {
    value: '', innerHTML: '', classList: {toggle() {}}
}]));
// Real browser selects clear their selection when options are replaced.
Object.defineProperty(controls.projectSelect, 'innerHTML', {set(value) {this.options = value; this.value = '';}});
const context = vm.createContext({$: key => controls[key], state: {project: 'tree-project'}, escapeHtml: String});
vm.runInContext(uploader.slice(uploader.indexOf('  function renderProjectOptions('), uploader.indexOf('\n  async function createSharedProject(')), context);
const projects = [{id: 'tree-project', name: 'Baumkataster'}, {id: 'other-project', name: 'Other'}];
context.renderProjectOptions(projects);
assert.equal(controls.projectSelect.value, 'tree-project', 'deep link selects Baumkataster');
controls.projectSelect.value = 'other-project';
context.renderProjectOptions(projects);
assert.equal(controls.projectSelect.value, 'other-project', 'refresh preserves user selection');
context.state.project = 'missing-project';
controls.projectSelect.value = '';
context.renderProjectOptions(projects);
assert.equal(controls.projectSelect.value, '', 'unknown project is never substituted');
let html = '';
const detailContext = vm.createContext({
    $: () => ({insertAdjacentHTML: (_where, value) => {html += value;}}),
    itemList: value => value || [], esc: String, appPath: String,
    sourceFileListHtml: () => '', requestedSourceJob: '', document: {body: {dataset: {geodataBase: '/geodaten'}}},
});
vm.runInContext(detail.slice(detail.indexOf('async function mountProjectSourceWorkbench('), detail.indexOf('\nfunction resultsRevert(')), detailContext);
(async () => {
    await detailContext.mountProjectSourceWorkbench({id: 'tree-project', metadata: {
        dataset_id: 'baumkataster', manual_upload_available: true,
    }}, {items: []}, []);
    assert.ok(html.includes('GeoPackage hochladen'), 'actual Project.to_dict metadata produces tree label');
    assert.ok(html.includes('href="/geodaten/admin?project=tree-project#upload" target="_top"'), 'link preserves project and exits shell iframe');
    console.log('Upload UI behavior passed: project preselection, selection retention, unknown project, tree DTO label and deep link.');
})();
