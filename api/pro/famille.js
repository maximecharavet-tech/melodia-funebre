// /api/pro/famille — voir lib/pro/routes/famille.cjs
import { servir } from '../../lib/pro/socle.cjs';
import famille from '../../lib/pro/routes/famille.cjs';

export default servir(famille, { methodes: 'POST', public: true, limite: [60, 60000] });
