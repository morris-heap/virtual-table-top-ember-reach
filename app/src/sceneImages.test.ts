// Images for an adventure's scenes (VTTER-223): their size and name before they go up, and what an upload that fails leaves.
import { afterEach, describe, expect, it, vi } from 'vitest'

const call = vi.fn(async (method: string, _path: string, _body?: unknown): Promise<unknown> =>
  method === 'POST' ? { image: { id: 'img-1', name: 'x' }, url: 'https://bucket.test/put', headers: {} } : undefined)
const putImage = vi.fn(async () => {})
vi.mock('./api/client.ts', () => ({ call }))
vi.mock('./characters/portrait.ts', () => ({
  openImage: async () => ({ width: 4000, height: 2000, close: () => {} }),
  encodeImage: async (c: { width: number }) => (c.width > 1300 ? null : { type: 'image/webp', size: c.width }),
  putImage, tooDetailed: () => new Error('Too detailed'),
}))
vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage: () => {} }) }) })

const { fitWithin, imageName, sceneImageApi } = await import('./sceneImages.ts')
afterEach(() => vi.clearAllMocks())

describe('a scene image', () => {
  it('keeps its shape, and is never made larger', () => {
    expect(fitWithin(4000, 2000, 1600)).toEqual({ w: 1600, h: 800 })
    expect(fitWithin(500, 1000, 1600)).toEqual({ w: 500, h: 1000 })
    expect(fitWithin(9000, 1, 960)).toEqual({ w: 960, h: 1 })
  })

  it('is named for its file', () => {
    expect(imageName('The cold.bell.png')).toBe('The cold.bell')
    expect(imageName('.png')).toBe('Image')
    expect(imageName(`${'x'.repeat(200)}.png`)).toHaveLength(80)
  })

  it('is made smaller until it fits, then goes up through the signed link', async () => {
    await sceneImageApi.upload('a1', new File(['x'], 'dock.png'))
    expect(call.mock.calls).toEqual([['POST', '/adventures/a1/images', { contentType: 'image/webp', size: 1280, name: 'dock' }]])
    expect(putImage).toHaveBeenCalledOnce()
  })

  it('comes off the adventure again when it does not arrive', async () => {
    putImage.mockRejectedValueOnce(new Error('Offline'))
    await expect(sceneImageApi.upload('a1', new File(['x'], 'dock.png'))).rejects.toThrow('Offline')
    expect(call).toHaveBeenLastCalledWith('DELETE', '/adventures/a1/images/img-1')
  })
})
