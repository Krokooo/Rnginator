import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { loadCaseLibrary, resetCaseCollection, clearCaseExperiments } from './caseLibraryApi'
import { caseStorageKey } from './caseStorage'
const collection={version:1,collection:{'joker-red':1},history:[{number:1,id:'joker-red'}],lastBatch:[{number:1,id:'joker-red'}]}
const fetchMock=vi.fn()
let local: Map<string,string>
beforeEach(() => {
  fetchMock.mockReset();vi.stubGlobal('fetch',fetchMock);local=new Map([[caseStorageKey,JSON.stringify(collection)]])
  vi.stubGlobal('window',{localStorage:{getItem:(key:string)=>local.get(key)??null,setItem:(key:string,value:string)=>local.set(key,value),removeItem:(key:string)=>local.delete(key)}})
})
afterEach(() => vi.unstubAllGlobals())
const reply=(data:unknown,status=200)=>fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(data),{status}))
test('pierwsze wejście przenosi zapis i współdzieli równoległe inicjalizacje',async()=>{
  reply({},401);reply({collection,runs:[]})
  const [a,b]=await Promise.all([loadCaseLibrary(),loadCaseLibrary()])
  expect(a).toEqual(b);expect(a.collection.opened).toBe(1);expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(JSON.parse(fetchMock.mock.calls[1][1].body).collection).toEqual(collection)
  expect(local.get(caseStorageKey+'.before-database')).toBe(JSON.stringify(collection))
})
test('istniejąca baza jest źródłem danych i nie jest nadpisywana lokalną kopią',async()=>{
  reply({collection:{version:1,collection:{},history:[],lastBatch:[]},runs:[]})
  expect((await loadCaseLibrary()).collection.opened).toBe(0)
  expect(fetchMock).toHaveBeenCalledOnce()
})
test('uszkodzone lokalne dane zatrzymują import bez usuwania zapisu',async()=>{
  local.set(caseStorageKey,'{broken');reply({},401)
  await expect(loadCaseLibrary()).rejects.toThrow('uszkodzony')
  expect(local.get(caseStorageKey)).toBe('{broken');expect(fetchMock).toHaveBeenCalledOnce()
})
test('błąd serwera pozostawia lokalną kopię i nie ponawia POST',async()=>{
  reply({},401);reply({},503)
  await expect(loadCaseLibrary()).rejects.toThrow()
  expect(local.get(caseStorageKey)).toBe(JSON.stringify(collection));expect(fetchMock).toHaveBeenCalledTimes(2)
})
test('reset kolekcji i czyszczenie eksperymentów używają osobnych endpointów',async()=>{
  reply({version:1,collection:{},history:[],lastBatch:[]})
  expect((await resetCaseCollection()).opened).toBe(0)
  fetchMock.mockResolvedValueOnce(new Response(null,{status:204}))
  await clearCaseExperiments()
  expect(fetchMock.mock.calls[0][0]).toContain('/collection');expect(fetchMock.mock.calls[1][0]).toContain('/experiments')
})
