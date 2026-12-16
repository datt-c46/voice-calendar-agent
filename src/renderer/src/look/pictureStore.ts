/** Where the user's own background picture is kept: in the browser storage of this machine, and nowhere else. */
const DATABASE = 'voice-calendar-pictures'
const STORE = 'pictures'

function finished<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function inStore<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const opening = indexedDB.open(DATABASE, 1)
  opening.onupgradeneeded = () => void opening.result.createObjectStore(STORE)
  const database = await finished(opening)
  try {
    const transaction = database.transaction(STORE, mode)
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
    })
    const [result] = await Promise.all([finished(work(transaction.objectStore(STORE))), done])
    return result
  } finally {
    database.close()
  }
}

/** Keeps the picture in place of the one before it, and returns its id. */
export async function savePicture(picture: Blob): Promise<string> {
  const id = crypto.randomUUID()
  await inStore('readwrite', (store) => {
    store.clear()
    return store.put(picture, id)
  })
  return id
}

/** undefined when there is no such picture any more. */
export async function readPicture(id: string): Promise<Blob | undefined> {
  return inStore('readonly', (store) => store.get(id) as IDBRequest<Blob | undefined>)
}

export async function deletePictures(): Promise<void> {
  await inStore('readwrite', (store) => store.clear())
}
