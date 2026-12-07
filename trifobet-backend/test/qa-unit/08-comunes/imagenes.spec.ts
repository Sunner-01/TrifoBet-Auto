import { v2 as cloudinary } from 'cloudinary';
import { ImageUploadService } from '../../../src/common/providers/image-upload.service';
jest.mock('cloudinary', () => ({
  v2: { uploader: { upload_stream: jest.fn() } },
}));
describe('Comunes / proveedor de imágenes simulado', () => {
  it('[UNI-170] subida entrega buffer y devuelve URL segura', async () => {
    const end = jest.fn();
    (cloudinary.uploader.upload_stream as jest.Mock).mockImplementation(
      (options, callback) => {
        callback(null, { secure_url: 'https://example.test/qa.png' });
        expect(options.folder).toBe('qa');
        return { end };
      },
    );
    const buffer = Buffer.from('imagen simulada');
    expect(await new ImageUploadService().uploadImage(buffer, 'qa')).toBe(
      'https://example.test/qa.png',
    );
    expect(end).toHaveBeenCalledWith(buffer);
  });
  it('[UNI-171] fallo del proveedor se propaga', async () => {
    (cloudinary.uploader.upload_stream as jest.Mock).mockImplementation(
      (options, callback) => {
        callback(new Error('fallo proveedor'));
        return { end: jest.fn() };
      },
    );
    await expect(
      new ImageUploadService().uploadImage(Buffer.from('qa'), 'qa'),
    ).rejects.toThrow('fallo proveedor');
  });
});
