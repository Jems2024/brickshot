import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import {
  adaptModelToArtDirection,
  ART_DIR_COLORS,
  ASSET_PATHS,
  AssetLibrary,
} from '../assets/AssetLibrary.ts';
import {
  GAMEPLAY_SFX_PATHS,
  MUSIC_AUDIO_PATHS,
  MUSIC_LOOP_SPECS,
  WEAPON_AUDIO_PATHS,
} from '../audio/ProceduralAudio.ts';
import { ALL_WEAPON_IDS } from '../weapons/WeaponBlueprints.ts';

const PUBLIC_ROOT = path.resolve(process.cwd(), 'public');

function flattenPaths(): string[] {
  const out: string[] = [ASSET_PATHS.envHdri];
  for (const t of Object.values(ASSET_PATHS.textures)) {
    out.push(t.diff, t.rough, t.normal);
  }
  for (const w of Object.values(ASSET_PATHS.weapons)) out.push(w);
  for (const a of Object.values(ASSET_PATHS.attachments)) out.push(a);
  for (const c of Object.values(ASSET_PATHS.characters)) out.push(c);
  for (const p of Object.values(ASSET_PATHS.props)) out.push(p);
  return out;
}

describe('Paso 2 — Verified CC0 1.0 GLB, HDRI & PBR Assets', () => {
  it('stores every ASSET_PATHS file under public/assets with valid magic bytes', () => {
    const paths = flattenPaths();
    expect(paths.length).toBeGreaterThanOrEqual(35);

    for (const rel of paths) {
      const full = path.join(PUBLIC_ROOT, rel.replace(/^\//, ''));
      expect(fs.existsSync(full), `Missing asset: ${rel}`).toBe(true);
      const buf = fs.readFileSync(full);
      expect(buf.length, `Empty asset: ${rel}`).toBeGreaterThan(512);

      if (rel.endsWith('.glb')) {
        expect(buf.toString('ascii', 0, 4), `Invalid GLB magic in ${rel}`).toBe('glTF');
      } else if (rel.endsWith('.gltf')) {
        const parsed = JSON.parse(buf.toString('utf8')) as { asset?: { version?: string } };
        expect(parsed.asset?.version, `Missing glTF asset version in ${rel}`).toBe('2.0');
      } else if (rel.endsWith('.hdr')) {
        expect(buf.toString('ascii', 0, 10), `Invalid HDR header in ${rel}`).toContain('#?RADIANCE');
      } else if (rel.endsWith('.jpg')) {
        expect(buf[0], `Invalid JPEG SOI in ${rel}`).toBe(0xff);
        expect(buf[1], `Invalid JPEG SOI in ${rel}`).toBe(0xd8);
      }
    }
  });

  it('documents CC0 1.0 Public Domain license for Kenney, Quaternius and Poly Haven', () => {
    const licPath = path.join(PUBLIC_ROOT, 'assets', 'LICENSES.md');
    expect(fs.existsSync(licPath)).toBe(true);
    const md = fs.readFileSync(licPath, 'utf8');
    expect(md).toContain('CC0 1.0');
    expect(md).toContain('Poly Haven');
    expect(md).toContain('Kenney');
    expect(md).toContain('Quaternius');
    for (const id of ALL_WEAPON_IDS) {
      expect(ASSET_PATHS.weapons[id]).toMatch(/\/assets\/weapons\/(kenney|quaternius)\/.+\.glb$/);
    }
  });

  it('adapts bright magenta/rainbow meshes into desaturated Golden Hour cyberpunk PBR palette', () => {
    const group = new THREE.Group();
    const geom = new THREE.BoxGeometry(1, 1, 1);
    const magentaMesh = new THREE.Mesh(
      geom,
      new THREE.MeshStandardMaterial({ color: 0xff00ff, name: 'NeonMagenta' }),
    );
    const darkMesh = new THREE.Mesh(
      geom,
      new THREE.MeshStandardMaterial({ color: 0x050505, name: 'Black' }),
    );
    group.add(magentaMesh, darkMesh);

    const created = adaptModelToArtDirection(group, 'weapon');
    expect(created.length).toBeGreaterThan(0);

    const mMat = magentaMesh.material as THREE.MeshStandardMaterial;
    const dMat = darkMesh.material as THREE.MeshStandardMaterial;
    expect(mMat.color.getHex()).not.toBe(0xff00ff);
    expect(Object.values(ART_DIR_COLORS)).toContain(mMat.color.getHex());
    expect(dMat.color.getHex()).toBe(ART_DIR_COLORS.graphite);

    for (const m of created) m.dispose();
    geom.dispose();
  });

  it('handles headless AssetLibrary lifecycle cleanly without window/DOM', async () => {
    const lib = new AssetLibrary();
    await lib.loadAll();
    expect(lib.getEnvironmentTexture()).toBeNull();
    expect(lib.cloneWeaponModel('snap9')).toBeNull();
    lib.dispose();
  });

  it('stores every CC0 1.0 weapon audio sample with valid MP3/ID3 headers and license entry', () => {
    const audioPaths: string[] = [];
    for (const pair of Object.values(WEAPON_AUDIO_PATHS.shots)) {
      audioPaths.push(pair[0], pair[1]);
    }
    for (const rel of Object.values(WEAPON_AUDIO_PATHS.mechanics)) {
      audioPaths.push(rel);
    }
    expect(audioPaths.length).toBe(26);

    for (const rel of audioPaths) {
      const full = path.join(PUBLIC_ROOT, rel.replace(/^\//, ''));
      expect(fs.existsSync(full), `Missing audio asset: ${rel}`).toBe(true);
      const buf = fs.readFileSync(full);
      expect(buf.length, `Empty audio asset: ${rel}`).toBeGreaterThan(512);
      const isId3 = buf.toString('ascii', 0, 3) === 'ID3';
      const isMpegSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
      expect(isId3 || isMpegSync, `Invalid MP3/ID3 header in ${rel}`).toBe(true);
    }

    const md = fs.readFileSync(path.join(PUBLIC_ROOT, 'assets', 'LICENSES.md'), 'utf8');
    expect(md).toContain('The Free Firearm Sound Library');
    expect(md).toContain('FreeFirearmsSFXLibrary');
  });

  it('stores all 6 gapless music loops and CC0 gameplay SFX with valid MP3/ID3 headers and loop specs', () => {
    const extraAudioPaths: string[] = [
      MUSIC_AUDIO_PATHS.menu,
      MUSIC_AUDIO_PATHS.combatNeon,
      MUSIC_AUDIO_PATHS.combatShip,
      MUSIC_AUDIO_PATHS.combatWobble,
      MUSIC_AUDIO_PATHS.victory,
      MUSIC_AUDIO_PATHS.defeat,
      GAMEPLAY_SFX_PATHS.steps[0],
      GAMEPLAY_SFX_PATHS.steps[1],
      GAMEPLAY_SFX_PATHS.explosion,
      GAMEPLAY_SFX_PATHS.impact,
    ];
    for (const rel of extraAudioPaths) {
      const full = path.join(PUBLIC_ROOT, rel.replace(/^\//, ''));
      expect(fs.existsSync(full), `Missing audio asset: ${rel}`).toBe(true);
      const buf = fs.readFileSync(full);
      expect(buf.length, `Empty audio asset: ${rel}`).toBeGreaterThan(1024);
      const isId3 = buf.toString('ascii', 0, 3) === 'ID3';
      const isMpegSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
      expect(isId3 || isMpegSync, `Invalid MP3/ID3 header in ${rel}`).toBe(true);
    }

    for (const [trackId, spec] of Object.entries(MUSIC_LOOP_SPECS)) {
      expect(spec.loopStart, `${trackId} loopStart`).toBeGreaterThanOrEqual(0);
      expect(spec.loopEnd, `${trackId} loopEnd`).toBeGreaterThan(spec.loopStart + 15);
      expect(spec.bpm, `${trackId} bpm`).toBeGreaterThan(80);
    }

    const md = fs.readFileSync(path.join(PUBLIC_ROOT, 'assets', 'LICENSES.md'), 'utf8');
    expect(md).toContain('OpenGameArt CC0 Gameplay SFX');
    expect(md).toContain('docks_at_dusk.mp3');
    expect(md).toContain('neon_noir_drop.mp3');
    expect(md).toContain('naval_thunder.mp3');
    expect(md).toContain('fps_wobble.mp3');
    expect(md).toContain('victory_protocol.mp3');
    expect(md).toContain('mournful_loop.mp3');
  });
});
