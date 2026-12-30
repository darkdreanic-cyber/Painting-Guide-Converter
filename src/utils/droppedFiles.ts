function readFile(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file((file) => {
      const path = entry.fullPath.replace(/^\//, '');
      if (path.includes('/')) {
        // Browsers only fill this in for the folder picker; the queue reads the folder name from it.
        Object.defineProperty(file, 'webkitRelativePath', { value: path });
      }
      resolve(file);
    }, reject);
  });
}

async function readFolder(entry: FileSystemDirectoryEntry): Promise<Array<File>> {
  const reader = entry.createReader();
  const files: Array<File> = [];
  for (;;) {
    // Hands over about 100 entries at a time, then an empty list.
    const batch = await new Promise<Array<FileSystemEntry>>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) {return files;}
    files.push(...(await Promise.all(batch.map(readEntry))).flat());
  }
}

function readEntry(entry: FileSystemEntry): Promise<Array<File>> {
  return entry.isDirectory
    ? readFolder(entry as FileSystemDirectoryEntry)
    : readFile(entry as FileSystemFileEntry).then((file) => [file]);
}

/** Every file in a drop, including those inside dropped folders. Call it from the drop event itself. */
export async function readDroppedFiles(data: DataTransfer): Promise<Array<File>> {
  // The browser empties the item list once the event is over, so collect the entries first.
  const entries = Array.from(data.items).flatMap((item) => item.webkitGetAsEntry() ?? []);
  if (entries.length === 0) {return Array.from(data.files);}
  return (await Promise.all(entries.map(readEntry))).flat();
}
