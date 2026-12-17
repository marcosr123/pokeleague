import axios from 'axios';

describe('PokéLeague API', () => {
  it('returns application health', async () => {
    const res = await axios.get('/api/health');
    expect(res.status).toBe(200);
    expect(res.data.status).toBe('ok');
  });

  it('lists public tournaments', async () => {
    const res = await axios.get('/api/public/tournaments');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.data)).toBe(true);
  });
});
