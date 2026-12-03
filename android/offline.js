// Adapt Android document ranges to the File interface used by RGSS3Archive and FolderSource.
async function startAndroidFolder() {
  const response = await fetch('/catalog');
  if (!response.ok) throw Error('Could not read the selected folder');
  const files = (await response.json()).map(([id, path, size, lastModified]) => {
    function slice(start = 0, end = size) {
      return {async arrayBuffer() {
        const response = await fetch('/document/' + id + '?start=' + start + '&end=' + Math.min(size, end));
        if (!response.ok) throw Error('Cannot read ' + path);
        return response.arrayBuffer();
      }};
    }
    return {name: path.split('/').pop(), webkitRelativePath: path, size, lastModified,
      slice, arrayBuffer: () => slice().arrayBuffer()};
  });
  await document.querySelector('#folder').onchange({target: {files}});
}
document.querySelector('#picker').addEventListener('click', event => {
  event.preventDefault();
  AndroidFiles.chooseFolder();
});
