#!/usr/bin/env python3
"""Rebuild the reviewed catalogue from checked-in factual source snapshots.

Python standard library only; no network is contacted. --check verifies that the
generated module exactly matches the current snapshots and transformation rules.
See data/catalog-v11/README.md for provenance, exclusions and model limitations.
"""
from pathlib import Path
import argparse
import hashlib
import json
import math
import re
import unicodedata
from collections import defaultdict
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data/catalog-v11'
OUTPUT = ROOT / 'star-nav/src/catalog-extra.js'
MOON_ELEMENTS = 'https://ssd.jpl.nasa.gov/sats/elem/'
MOON_PHYSICAL = 'https://ssd.jpl.nasa.gov/sats/phys_par/'
SBDB = 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr='
ASTEROID_FACTS = 'https://science.nasa.gov/solar-system/asteroids/facts/'
SIZE_FORMULA = 'https://cneos.jpl.nasa.gov/tools/ast_size_est.html'
TERMS = 'https://nadc.china-vo.org/astrodict/termdetails?id='
EARTH_MASS_KG = 5.9722e24
EARTH_GM = 398600.435507  # km^3 s^-2, used only for conversion to Earth masses.
PARSEC_TO_LY = 3.26156
EARTH_RADIUS_KM = 6371
SOLAR_RADIUS_KM = 696340
PARENT_AU = {'earth': 1, 'mars': 1.524, 'jupiter': 5.203, 'saturn': 9.537, 'uranus': 19.19, 'neptune': 30.07, 'pluto': 39.48}
CORE_MOONS = {
    '301': 'moon', '401': 'phobos', '402': 'deimos',
    '501': 'io', '502': 'europa', '503': 'ganymede', '504': 'callisto',
    '601': 'mimas', '602': 'enceladus', '603': 'tethys', '604': 'dione',
    '605': 'rhea', '606': 'titan', '608': 'iapetus',
    '701': 'ariel', '702': 'umbriel', '703': 'titania', '704': 'oberon', '705': 'miranda',
    '801': 'triton', '901': 'charon',
}
CORE_SMALL_BODIES = {'1': 'ceres', '2': 'pallas', '4': 'vesta', '10': 'hygiea', '433': 'eros', '101955': 'bennu', '162173': 'ryugu', '134340': 'pluto', '136108': 'haumea', '136472': 'makemake', '136199': 'eris'}


def load(name):
    return json.loads((DATA / name).read_text())


def key(value):
    return re.sub('[^a-z0-9]', '', unicodedata.normalize('NFKD', value).encode('ascii', 'ignore').decode().lower())


def num(value):
    """Do not turn upper limits ('<0.0002') or absent values into measurements."""
    try:
        n = float(value)
        return n if math.isfinite(n) else None
    except (ValueError, TypeError):
        return None


def positive(value):
    n = num(value)
    return n if n is not None and n > 0 else None


def density_mass(radius_km, density_kg_m3):
    return 4 * math.pi / 3 * (radius_km * 1000) ** 3 * density_kg_m3 / EARTH_MASS_KG


def unique(values):
    return list(dict.fromkeys(v for v in values if v))


def aliases(terms):
    return unique(v.strip() for t in terms for v in re.split('[;；]', t['chinese']))


def reference(value):
    if not isinstance(value, str):
        return None
    match = re.search(r'href=[\"\']?([^\s\"\'>]+)', value)
    if not match:
        return None
    return {'url': urljoin('https://exoplanetarchive.ipac.caltech.edu/', match.group(1)), 'label': re.sub('<[^>]+>', '', value).strip()}


def extrasolar_catalog():
    provenance = load('nasa-chinese-hosts-mapping-provenance.json')
    planets = load('nasa-chinese-hosts-planets.json')
    by_host = defaultdict(list)
    for row in planets:
        by_host[row['hostname']].append(row)
    systems, bodies = [], []
    source_url = provenance['sources']['planetRows']['url']
    for host in provenance['hosts']:
        rows = by_host[host['archiveName']]
        assert rows and len(rows) == host['archivePlanetCount'], 'Incomplete host planets: ' + host['archiveName']
        assert host['officialAliasLookup']['lookup_status'] == 'OK'
        first = rows[0]
        for row in rows:
            assert row['hip_name'] == 'HIP ' + str(host['hip']) or row['hd_name'] == 'HD ' + str(host['hd']), 'Host identity mismatch'
            for field in ['sy_dist','st_rad','st_mass','pl_orbsmax','pl_rade','pl_bmasse']:
                assert positive(row[field]), 'Missing required field ' + row['pl_name'] + ' ' + field
        ra, dec, distance = num(first['ra']), num(first['dec']), float(first['sy_dist']) * PARSEC_TO_LY
        assert ra is not None and 0 <= ra < 360 and dec is not None and -90 <= dec <= 90 and 0 < distance <= 300
        alpha, delta = math.radians(ra), math.radians(dec)
        system_id = 'nasa:' + host['archiveName'].lower()
        spectrum = first['st_spectype'] or host['hygSpectrum']
        star_class = next((c for c in spectrum if c in 'OBAFGKM'), 'G')
        host_aliases = unique([host['archiveName'], host['name'], host['properName']] + host['aliases'])
        systems.append({
            'id': system_id, 'name': host['name'] + ' 恒星系', 'archiveName': host['archiveName'],
            'atlasStarId': 'hyg-' + str(host['hygId']), 'aliases': host_aliases,
            'xyz': [distance * math.cos(delta) * math.cos(alpha), distance * math.cos(delta) * math.sin(alpha), distance * math.sin(delta)],
            'ra': ra, 'dec': dec, 'ly': distance, 'mass': float(first['st_mass']), 'radius': float(first['st_rad']) * SOLAR_RADIUS_KM,
            'spect': spectrum, 'class': star_class, 'coordinateFrame': 'ICRS', 'catalog': 'NASA Exoplanet Archive pscomppars',
            'sourceUrl': source_url, 'nameSourceUrl': host['chineseNameSource'],
            'identitySourceUrl': host['officialAliasLookup']['url'], 'retrievedAt': provenance['retrievedUtc'],
        })
        for row in rows:
            estimated_radius = 'CALCULATED_VALUE' in (row.get('pl_rade_reflink') or '')
            minimum_mass = row.get('pl_bmassprov') == 'Msini'
            estimates = ['position', 'terrain'] + (['radius'] if estimated_radius else []) + (['mass'] if minimum_mass else [])
            name = host['name'] + ' ' + row['pl_letter']
            bodies.append({
                'id': 'nasa:' + row['pl_name'].lower(), 'name': name, 'archiveName': row['pl_name'],
                'aliases': unique([name, row['pl_name'], host['properName'] + ' ' + row['pl_letter'], host['archiveName'] + ' ' + row['pl_letter']]),
                'system': system_id, 'au': float(row['pl_orbsmax']), 'radius': float(row['pl_rade']) * EARTH_RADIUS_KM,
                'mass': float(row['pl_bmasse']), 'style': 'gas', 'real': True, 'parent': None, 'orbit': 0,
                'estimatedType': '气体富集外观为演示推演；星表的质量和半径不代表已观测表面',
                'estimates': estimates, 'radiusMethod': 'NASA archive calculated value' if estimated_radius else 'NASA archive referenced radius',
                'massMethod': 'NASA archive minimum mass (M sin i)' if minimum_mass else 'NASA archive mass parameter', 'massIsMinimum': minimum_mass,
                'sourceUrl': source_url, 'sources': [source_url, host['officialAliasLookup']['url']],
                'nameSources': [host['chineseNameSource']], 'retrievedAt': provenance['retrievedUtc'],
                'discoveryMethod': row['discoverymethod'], 'discoveryYear': row['disc_year'],
                'parameterReferences': {k: reference(row.get(k + '_reflink')) for k in ['pl_rade','pl_bmasse','pl_orbsmax','pl_orbper']},
                'orbitalElements': {'eccentricity': row['pl_orbeccen'], 'inclination': row['pl_orbincl'], 'periodDays': row['pl_orbper']},
                'positionStatus': '宿主坐标与轨道半长轴来自 NASA 星表；行星当前方位、轨道相位和外观为演示推演',
                'surfaceEvidence': {'classification': 'not-reviewed', 'basis': 'Confirmed-planet table establishes catalogue membership, not a measured solid landing surface', 'sources': [source_url]},
            })
    return systems, bodies


def build():
    manifest = load('source-manifest.json')
    asteroids = load('jpl-asteroids.json')['records']
    nasa_moon_data = load('nasa-moon-surface-reviews.json')
    nasa_moon_reviews = {(r['parent'].lower(), r['name']): r for r in nasa_moon_data['records']}
    moon_rows = load('jpl-moons.json')
    # JPL can publish multiple element solutions for the same satellite (Puck
    # in this snapshot). The navigation identity is the satellite code, not a
    # row number. Use the latest epoch and preserve all source rows in JSON.
    moon_by_code = {}
    for row in sorted(moon_rows, key=lambda m: (m['epochTDB'], m['ephemeris'])):
        previous = moon_by_code.get(row['code'])
        if previous and (previous['name'], previous['parent']) != (row['name'], row['parent']):
            raise ValueError('Satellite-code identity conflict: ' + row['code'])
        moon_by_code[row['code']] = row
    moons = sorted(moon_by_code.values(), key=lambda m: int(m['code']))
    asteroid_terms, moon_terms = defaultdict(list), defaultdict(list)
    for t in load('nadc-asteroid-names.json'):
        asteroid_terms[key(t['english'])].append(t)
    for t in load('nadc-moon-names.json'):
        moon_terms[key(t['english'])].append(t)
    extra, core, excluded = [], {}, []
    moon_physical_count = 0
    moon_nasa_count = 0
    asteroid_diameter_count = 0
    included_asteroids = 0

    for m in moons:
        parent = m['parent'].lower()
        if parent not in PARENT_AU or not positive(m['aKm']):
            raise ValueError('Unsupported moon parent/orbit: ' + m['name'])
        terms = moon_terms[key(m['name'])]
        chinese = aliases(terms)
        term_urls = unique(TERMS + str(t['termId']) for t in terms)
        physical = m['physical']
        nasa_review = nasa_moon_reviews.get((parent, m['name']))
        radius = positive(physical['radiusKm']) if physical else positive(nasa_review['radiusKm']) if nasa_review else None
        reviewed_solid = physical is not None or nasa_review is not None
        moon_physical_count += physical is not None
        moon_nasa_count += nasa_review is not None and physical is None
        gm = positive(physical['GM']) if physical else None
        estimates = ['position', 'terrain']
        if nasa_review and nasa_review.get('radiusEstimated'):
            estimates.append('radius')
        if radius is None:
            # This is a rendering proxy, not an estimate of an observed radius.
            radius = 1
            estimates.append('radius')
        mass = gm / EARTH_GM if gm else density_mass(radius, 1500)
        if not gm:
            estimates.append('mass')
        physical_sources = [MOON_PHYSICAL] if physical else nasa_review['sources'] if nasa_review else []
        source_urls = [MOON_ELEMENTS] + physical_sources + term_urls
        metadata = {
            'archiveName': m['name'], 'aliases': unique([m['name'], m['code']] + chinese),
            'sourceCode': m['code'], 'sourceUrl': physical_sources[0] if physical_sources else MOON_ELEMENTS,
            'sources': source_urls, 'nameSources': term_urls,
            'retrievedAt': nasa_moon_data['retrievedAt'] if nasa_review else manifest['retrievedAt'],
            'orbitalElements': {k: m[k] for k in ['frame', 'epochTDB', 'ephemeris', 'eccentricity', 'inclination', 'periodDays']},
            'positionStatus': '轨道半长轴来自 JPL；当前方位、轨道相位和外观属于演示推演，并非实时星历',
            'surfaceEvidence': {
                'classification': 'solid-object' if reviewed_solid else 'not-reviewed',
                'basis': 'JPL natural-satellite physical-parameter record; solid moon identity, not a radius threshold' if physical else nasa_review['solidEvidenceSummary'] if nasa_review else 'JPL named-satellite orbital record only; physical surface review incomplete',
                'sources': physical_sources if reviewed_solid else [MOON_ELEMENTS],
            },
        }
        if m['code'] in CORE_MOONS:
            core[CORE_MOONS[m['code']]] = metadata
            continue
        extra.append({
            'id': 'moon_' + m['code'],
            'name': (chinese[0] + ' · ' + m['name']) if chinese else m['name'],
            'system': 'sol', 'au': PARENT_AU[parent], 'parent': parent, 'orbit': float(m['aKm']),
            'radius': radius, 'mass': mass, 'real': True,
            'style': 'rock' if parent in ['earth', 'mars', 'jupiter'] else 'ice',
            'estimates': estimates,
            'radiusMethod': 'JPL published mean radius' if physical else nasa_review['radiusMethod'] if nasa_review else 'unmeasured: 1 km rendering proxy; not a physical estimate',
            'massMethod': 'published GM / Earth GM' if gm else 'simulation density 1500 kg/m³; not a measured mass',
            **metadata,
        })

    for a in asteroids:
        semi_major = num(a['a'])
        if semi_major is None or semi_major <= 0 or num(a['e']) is None or num(a['e']) >= 1:
            excluded.append({'designation': a['pdes'], 'name': a['name'], 'reason': 'unbound-orbit-unsupported'})
            continue
        if not str(a['kind']).startswith('a'):
            raise ValueError('Non-asteroid record: ' + a['pdes'])
        terms = asteroid_terms[key(a['name'])]
        chinese = aliases(terms)
        if not chinese:
            raise ValueError('Missing Chinese-name provenance: ' + a['name'])
        included_asteroids += 1
        term_urls = unique(TERMS + str(t['termId']) for t in terms)
        diameter = positive(a['diameter'])
        asteroid_diameter_count += diameter is not None
        estimates = ['position', 'terrain']
        if diameter:
            radius_method = 'JPL SBDB effective diameter / 2'
        else:
            h = num(a['H'])
            if h is None:
                raise ValueError('Missing both diameter and H: ' + a['pdes'])
            albedo = positive(a['albedo']) or 0.14
            # CNEOS equation; assumed albedo and spherical geometry can give
            # large size errors. This never decides whether an object is solid.
            diameter = 10 ** (3.1236 - 0.5 * math.log10(albedo) - 0.2 * h)
            radius_method = 'H/albedo estimate (CNEOS); pV=' + str(albedo) + (' assumed' if not positive(a['albedo']) else ' from SBDB')
            estimates.append('radius')
        radius = diameter / 2
        gm = positive(a['GM'])
        mass = gm / EARTH_GM if gm else density_mass(radius, 2000)
        if not gm:
            estimates.append('mass')
        lookup = SBDB + a['pdes']
        metadata = {
            'archiveName': a['name'], 'number': a['pdes'],
            'aliases': unique([a['name'], a['pdes'], a['pdes'] + ' ' + a['name']] + chinese),
            'sourceUrl': lookup, 'sources': [lookup, ASTEROID_FACTS] + term_urls,
            'nameSources': term_urls, 'retrievedAt': manifest['retrievedAt'],
            'orbitalElements': {'eccentricity': num(a['e']), 'inclination': num(a['i'])},
            'positionStatus': '轨道半长轴来自 JPL；当前方位、轨道相位和外观属于演示推演，并非实时星历',
            'surfaceEvidence': {
                'classification': 'solid-object',
                'basis': 'JPL asteroid classification plus NASA asteroid physical category; does not certify terrain or landing safety',
                'sources': [lookup, ASTEROID_FACTS],
            },
        }
        if a['pdes'] in CORE_SMALL_BODIES:
            core[CORE_SMALL_BODIES[a['pdes']]] = metadata
            continue
        extra.append({
            'id': 'asteroid_' + a['pdes'], 'name': chinese[0],
            'system': 'sol', 'au': semi_major, 'radius': radius, 'mass': mass,
            'style': 'ice' if semi_major > 30 else 'rock', 'parent': None, 'orbit': 0, 'real': True,
            'estimates': estimates, 'radiusMethod': radius_method,
            'massMethod': 'published GM / Earth GM' if gm else 'simulation density 2000 kg/m³; not a measured mass',
            'sizeSourceUrl': SIZE_FORMULA if 'radius' in estimates else lookup,
            **metadata,
        })
    systems, exoplanets = extrasolar_catalog()
    extra.extend(exoplanets)
    ids = [b['id'] for b in extra]
    assert len(ids) == len(set(ids)), 'Generated IDs must be unique'
    assert not set(ids).intersection(core), 'Generated/core IDs overlap'
    info = {
        'version': '1.1', 'retrievedAt': manifest['retrievedAt'],
        'addedSystems': len(systems), 'addedExoplanets': len(exoplanets),
        'addedBodies': len(extra),
        'addedSolidBodies': sum(b['surfaceEvidence']['classification'] == 'solid-object' for b in extra),
        'namedMoonElementRows': len(moon_rows), 'namedMoons': len(moons), 'moonsWithJplPhysicalRecords': moon_physical_count,
        'moonsWithNasaSupplementalReviews': moon_nasa_count, 'moonsWithReviewedPhysicalRecords': moon_physical_count + moon_nasa_count,
        'matchedChineseSmallBodies': len(asteroids), 'includedChineseSmallBodies': included_asteroids,
        'includedSmallBodiesWithCatalogDiameter': asteroid_diameter_count,
        'coreRecordsAnnotated': len(core), 'excluded': excluded,
        'sourceSnapshotHashes': {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(DATA.glob('*.json'))},
    }
    dumps = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    module = '// Generated by scripts/rebuild-catalog-v11.py; edit source snapshots or generator, not this file.\n'
    module += '// Provenance, exclusions, measured vs estimated values: data/catalog-v11/README.md.\n'
    module += 'export const EXTRA_SYSTEMS = [\n' + ',\n'.join('  ' + dumps(s) for s in systems) + '\n];\n'
    module += 'export const EXTRA_BODIES = [\n' + ',\n'.join('  ' + dumps(b) for b in extra) + '\n];\n'
    module += 'export const CORE_CATALOG_METADATA = ' + dumps(core) + ';\n'
    module += "export const EXTRA_SOLID_IDS = new Set(EXTRA_BODIES.filter(b => b.surfaceEvidence.classification === 'solid-object').map(b => b.id));\n"
    module += 'export const CATALOG_EXTENSION_INFO = ' + dumps(info) + ';\n'
    return module, info


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='compare without writing')
    args = parser.parse_args()
    module, info = build()
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text() != module:
            raise SystemExit('Catalogue differs. Run python scripts/rebuild-catalog-v11.py')
        print('Catalogue matches checked-in source snapshots.')
    else:
        OUTPUT.write_text(module)
        print('Wrote ' + str(OUTPUT.relative_to(ROOT)))
    print(json.dumps({k: v for k, v in info.items() if k != 'sourceSnapshotHashes'}, ensure_ascii=False))
