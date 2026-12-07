import { ValidationPipe } from '@nestjs/common';
import { CrearApuestaDto, SeleccionDto } from '../../src/apuestas-deportivas/dto/crear-apuesta.dto';

describe('Integración de ValidationPipe, transformación y DTO anidado', () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true });
  const metadata = { type: 'body' as const, metatype: CrearApuestaDto };
  const base = { tipo: 'simple', monto: 10, selecciones: [{ eventoId: 1, mercado: '1X2', seleccion: '1', cuota: 2 }] };
  test.each([2, 10, 100, 9999, 10000])('transforma y limpia una apuesta válida de %s', async (monto) => {
    const result = await pipe.transform({ ...base, monto, saldo: 999999 }, metadata);
    expect(result).toBeInstanceOf(CrearApuestaDto);
    expect(result.selecciones[0]).toBeInstanceOf(SeleccionDto);
    expect(result.monto).toBe(monto);
    expect(result).not.toHaveProperty('saldo');
  });
  test.each([
    ['sin selecciones', { selecciones: [] }],
    ['selecciones no arreglo', { selecciones: {} }],
    ['cuota inferior', { selecciones: [{ ...base.selecciones[0], cuota: 1 }] }],
    ['cuota superior', { selecciones: [{ ...base.selecciones[0], cuota: 501 }] }],
    ['tipo desconocido', { tipo: 'otro' }],
  ])('rechaza %s en la tubería completa', async (_label, change) => {
    await expect(pipe.transform({ ...base, ...change }, metadata)).rejects.toMatchObject({ status: 400 });
  });
});
