type Host = {
  name: string;
  address: string;
  /** French law asks for the site host's number, not for the database's. */
  phone?: string;
  url: string;
};

/**
 * Who hosts the sites, as /mentions-legales must say. When they move, this is
 * the only file to change: drop `database` if the same company hosts both, and
 * set `outsideEu` to false once no company here is outside the European Union.
 */
export const hosting: { site: Host; database?: Host; outsideEu: boolean } = {
  // https://vercel.com/legal/dmca-policy, read on 2027-01-01.
  site: {
    name: 'Vercel Inc.',
    address: '440 N Barranca Ave #4133, Covina, CA 91723, USA',
    phone: '+1 559 288 7060',
    url: 'https://vercel.com',
  },
  // Neon belongs to Databricks: https://www.databricks.com/legal/privacynotice,
  // read on 2027-01-01.
  database: {
    name: 'Neon (Databricks, Inc.)',
    address: 'One Sansome St., Suite 2900, San Francisco, CA 94104, USA',
    url: 'https://neon.com',
  },
  outsideEu: true,
};
