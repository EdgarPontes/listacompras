import { fetchPublicText, isPublicIp, parseSafePublicUrl } from './safeUrl';

describe('isPublicIp', () => {
  it.each([
    '127.0.0.1',
    '10.0.0.1',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    '2001:db8::1',
    '::ffff:127.0.0.1',
  ])('bloqueia endereço privado ou reservado %s', address => {
    expect(isPublicIp(address)).toBe(false);
  });

  it.each(['1.1.1.1', '8.8.8.8', '2606:4700:4700::1111', '2001:4860:4860::8888'])(
    'permite endereço público %s',
    address => {
      expect(isPublicIp(address)).toBe(true);
    }
  );
});

describe('parseSafePublicUrl', () => {
  it('aceita HTTP/HTTPS público nas portas permitidas', () => {
    expect(parseSafePublicUrl('https://example.com/cupom').toString()).toBe(
      'https://example.com/cupom'
    );
    expect(() => parseSafePublicUrl('http://example.com:80/cupom')).not.toThrow();
    expect(() => parseSafePublicUrl('https://example.com:443/cupom')).not.toThrow();
  });

  it.each([
    'file:///etc/passwd',
    'ftp://example.com/file',
    'http://user:password@example.com/cupom',
    'https://example.com:8443/cupom',
    `https://example.com/${'a'.repeat(3_000)}`,
  ])('rejeita URL perigosa ou inválida %s', raw => {
    expect(() => parseSafePublicUrl(raw)).toThrow();
  });

  it.each(['http://localhost/cupom', 'http://[::1]/cupom', 'http://127.0.0.1/cupom'])(
    'bloqueia host interno antes da conexão %s',
    async raw => {
      await expect(fetchPublicText(raw)).rejects.toThrow();
    }
  );
});
