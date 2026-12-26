import * as THREE from 'three';
import {
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  GOAL_WIDTH,
  PITCH_HALF_L,
  PITCH_HALF_W,
  PITCH_LENGTH,
  PITCH_WIDTH,
} from './rules';
import { createAdBoardTexture, createCrowdTexture, createNetTexture, createPitchTexture } from './textures';
import type { TeamData, TournamentMode } from './types';

export interface PlayerRig {
  group: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  ring: THREE.Mesh;
  shadow: THREE.Mesh;
}

export interface GoalRig {
  group: THREE.Group;
  backNetMesh: THREE.Mesh;
  backNetBasePos: Float32Array;
  rippleTime: number;
  rippleX: number;
  rippleY: number;
  rippleStrength: number;
}

/**
 * Builds a composite articulated 3D football player (8+ distinct parts),
 * pivoted at bottom-center (y = 0) with varied roughness/metalness.
 */
export function buildPlayerRig(
  team: TeamData,
  isGoalkeeper: boolean,
  shadowTex: THREE.Texture
): PlayerRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const jerseyColor = isGoalkeeper ? team.gkColor : team.primaryColor;
  const shortsColor = isGoalkeeper ? '#0f172a' : team.secondaryColor;
  const sockColor = isGoalkeeper ? team.gkColor : team.primaryColor;

  const jerseyMat = new THREE.MeshStandardMaterial({
    color: jerseyColor,
    roughness: 0.78,
    metalness: 0.05,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: shortsColor,
    roughness: 0.82,
    metalness: 0.04,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: ['#f1c7a5', '#d9a077', '#8d5b3e', '#e5b895'][Math.floor(Math.random() * 4)],
    roughness: 0.68,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: ['#111827', '#3b2414', '#5c3c24', '#0f172a'][Math.floor(Math.random() * 4)],
    roughness: 0.85,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: isGoalkeeper ? '#f8fafc' : team.accentColor,
    roughness: 0.35,
    metalness: 0.25,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: sockColor,
    roughness: 0.78,
  });

  // Ground contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.58, 16),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.018;
  group.add(shadow);

  // Subtle selection / teammate / carrier indicator ring (hidden unless active)
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.52, 0.68, 24),
    new THREE.MeshBasicMaterial({
      color: '#facc15',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.026;
  ring.visible = false;
  group.add(ring);

  // Torso (jersey + shoulder collar)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 0.26), jerseyMat);
  torso.position.y = 1.18;
  torso.castShadow = true;
  body.add(torso);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.14, 0.08, 10),
    new THREE.MeshStandardMaterial({ color: team.accentColor, roughness: 0.7 })
  );
  collar.position.y = 1.46;
  body.add(collar);

  // Shorts pelvis
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.22, 0.25), shortsMat);
  pelvis.position.y = 0.84;
  pelvis.castShadow = true;
  body.add(pelvis);

  // Head + Hair
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), skinMat);
  head.position.y = 1.62;
  head.castShadow = true;
  body.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.position.set(0, 1.635, -0.015);
  body.add(hair);

  // Legs (left/right pivoted at hip y = 0.82)
  const makeLeg = (xOffset: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(xOffset, 0.82, 0);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.34, 0.16), shortsMat);
    thigh.position.y = -0.17;
    leg.add(thigh);

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.38, 8), sockMat);
    calf.position.y = -0.52;
    leg.add(calf);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.24), bootMat);
    boot.position.set(0, -0.77, 0.045);
    boot.castShadow = true;
    leg.add(boot);

    return leg;
  };

  const leftLeg = makeLeg(-0.125);
  const rightLeg = makeLeg(0.125);
  body.add(leftLeg);
  body.add(rightLeg);

  // Arms (left/right pivoted at shoulder y = 1.40)
  const makeArm = (xOffset: number): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(xOffset, 1.4, 0);

    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.13), jerseyMat);
    sleeve.position.y = -0.1;
    arm.add(sleeve);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.34, 8), skinMat);
    forearm.position.y = -0.34;
    arm.add(forearm);

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(isGoalkeeper ? 0.072 : 0.052, 8, 8),
      isGoalkeeper
        ? new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 })
        : skinMat
    );
    hand.position.y = -0.52;
    arm.add(hand);

    return arm;
  };

  const leftArm = makeArm(-0.29);
  const rightArm = makeArm(0.29);
  body.add(leftArm);
  body.add(rightArm);

  return { group, body, leftLeg, rightLeg, leftArm, rightArm, ring, shadow };
}

/**
 * Builds the first-person player's visible cleats & lower shins below the camera view.
 */
export function buildFirstPersonBoots(team: TeamData): {
  group: THREE.Group;
  leftFoot: THREE.Group;
  rightFoot: THREE.Group;
} {
  const group = new THREE.Group();

  const bootMat = new THREE.MeshStandardMaterial({
    color: team.accentColor === '#f8fafc' ? '#f97316' : team.accentColor,
    roughness: 0.32,
    metalness: 0.35,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.65,
    metalness: 0.2,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: team.primaryColor,
    roughness: 0.8,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.4,
  });

  const makeFoot = (x: number): THREE.Group => {
    const f = new THREE.Group();
    f.position.set(x, 0.14, -0.38);

    // Cleat upper body
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.09, 0.3), bootMat);
    upper.position.set(0, -0.02, -0.06);
    f.add(upper);

    // Rounded toe box
    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.074, 10, 8), bootMat);
    toe.scale.set(1, 0.62, 1.35);
    toe.position.set(0, -0.025, -0.2);
    f.add(toe);

    // Sole plate + stripe accent
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.028, 0.32), soleMat);
    sole.position.set(0, -0.075, -0.06);
    f.add(sole);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.022, 0.12), stripeMat);
    stripe.position.set(0, 0.0, -0.08);
    f.add(stripe);

    // Lower sock cuff rising out of boot
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.056, 0.24, 10), sockMat);
    cuff.position.set(0, 0.12, 0.04);
    cuff.rotation.x = 0.22;
    f.add(cuff);

    return f;
  };

  const leftFoot = makeFoot(-0.19);
  const rightFoot = makeFoot(0.19);
  group.add(leftFoot);
  group.add(rightFoot);

  return { group, leftFoot, rightFoot };
}

/**
 * Builds a complete stadium goal with brushed metallic frame, stanchions,
 * and a deformable back net mesh that ripples physically on impact.
 */
export function buildGoal(zPos: number, faceDir: number, netTex: THREE.CanvasTexture): GoalRig {
  const group = new THREE.Group();
  group.position.set(0, 0, zPos);

  const postMat = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    roughness: 0.26,
    metalness: 0.72,
  });

  const postR = 0.095;
  // Left & Right posts
  const postGeo = new THREE.CylinderGeometry(postR, postR, GOAL_HEIGHT, 10);
  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(-GOAL_HALF_W, GOAL_HEIGHT / 2, 0);
  leftPost.castShadow = true;
  group.add(leftPost);

  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(GOAL_HALF_W, GOAL_HEIGHT / 2, 0);
  rightPost.castShadow = true;
  group.add(rightPost);

  // Crossbar
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, GOAL_WIDTH + postR * 2, 10), postMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, GOAL_HEIGHT, 0);
  bar.castShadow = true;
  group.add(bar);

  // Back depth support bars (extend away from pitch)
  const backZ = -faceDir * GOAL_DEPTH;
  const sideBarGeo = new THREE.CylinderGeometry(0.045, 0.045, GOAL_DEPTH, 8);
  for (const sx of [-GOAL_HALF_W, GOAL_HALF_W]) {
    const topSide = new THREE.Mesh(sideBarGeo, postMat);
    topSide.rotation.x = Math.PI / 2;
    topSide.position.set(sx, GOAL_HEIGHT, backZ / 2);
    group.add(topSide);

    const botSide = new THREE.Mesh(sideBarGeo, postMat);
    botSide.rotation.x = Math.PI / 2;
    botSide.position.set(sx, 0.04, backZ / 2);
    group.add(botSide);

    const backPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, GOAL_HEIGHT, 8), postMat);
    backPost.position.set(sx, GOAL_HEIGHT / 2, backZ);
    group.add(backPost);
  }
  const backBotBar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, GOAL_WIDTH, 8), postMat);
  backBotBar.rotation.z = Math.PI / 2;
  backBotBar.position.set(0, 0.04, backZ);
  group.add(backBotBar);

  // Net material
  const backTex = netTex.clone();
  backTex.repeat.set(9, 4);
  backTex.needsUpdate = true;
  const netMat = new THREE.MeshBasicMaterial({
    map: backTex,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Deformable back net (subdivided plane for smooth ripple waves)
  const backGeo = new THREE.PlaneGeometry(GOAL_WIDTH, GOAL_HEIGHT, 16, 8);
  const backNetMesh = new THREE.Mesh(backGeo, netMat);
  backNetMesh.position.set(0, GOAL_HEIGHT / 2, backZ);
  const basePos = new Float32Array(backGeo.attributes.position.array);
  group.add(backNetMesh);

  // Side & top nets
  const sideTex = netTex.clone();
  sideTex.repeat.set(4, 4);
  sideTex.needsUpdate = true;
  const sideNetMat = new THREE.MeshBasicMaterial({
    map: sideTex,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (const sx of [-GOAL_HALF_W, GOAL_HALF_W]) {
    const sNet = new THREE.Mesh(new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_HEIGHT, 4, 4), sideNetMat);
    sNet.rotation.y = Math.PI / 2;
    sNet.position.set(sx, GOAL_HEIGHT / 2, backZ / 2);
    group.add(sNet);
  }
  const topTex = netTex.clone();
  topTex.repeat.set(9, 4);
  topTex.needsUpdate = true;
  const tNet = new THREE.Mesh(
    new THREE.PlaneGeometry(GOAL_WIDTH, GOAL_DEPTH, 8, 4),
    new THREE.MeshBasicMaterial({
      map: topTex,
      transparent: true,
      opacity: 0.76,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  tNet.rotation.x = Math.PI / 2;
  tNet.position.set(0, GOAL_HEIGHT, backZ / 2);
  group.add(tNet);

  return {
    group,
    backNetMesh,
    backNetBasePos: basePos,
    rippleTime: 99,
    rippleX: 0,
    rippleY: 0,
    rippleStrength: 0,
  };
}

/**
 * Updates deformable goal net vertices each frame when a goal is scored.
 */
export function updateGoalNetRipple(goal: GoalRig, dt: number): void {
  if (goal.rippleTime > 2.2) return;
  goal.rippleTime += dt;
  const posAttr = goal.backNetMesh.geometry.attributes.position as THREE.BufferAttribute;
  const base = goal.backNetBasePos;
  const t = goal.rippleTime;
  const damp = Math.exp(-t * 2.4) * goal.rippleStrength;

  for (let i = 0; i < posAttr.count; i++) {
    const bx = base[i * 3];
    const by = base[i * 3 + 1];
    // Anchor perimeter of net to goalposts
    const edgeFactor =
      Math.max(0, 1 - Math.abs(bx) / (GOAL_HALF_W + 0.01)) *
      Math.max(0, 1 - Math.abs(by) / (GOAL_HEIGHT * 0.52));
    const dist = Math.hypot(bx - goal.rippleX, by - goal.rippleY);
    const wave = Math.cos(dist * 3.2 - t * 14) * damp * Math.exp(-dist * 0.35);
    posAttr.setZ(i, wave * Math.min(1, edgeFactor * 2.4));
  }
  posAttr.needsUpdate = true;
}

/**
 * Builds the entire night stadium environment: mowed turf pitch, perimeter apron,
 * LED ad boards, tiered spectator stands, roof canopy, 4 corner floodlight towers,
 * corner flags, goals, and distant skyline rim.
 */
export function buildStadium(
  scene: THREE.Scene,
  mode: TournamentMode,
  maxAnisotropy: number
): { homeGoal: GoalRig; awayGoal: GoalRig; disposables: Array<{ dispose: () => void }> } {
  const disposables: Array<{ dispose: () => void }> = [];

  // Extended dark grass apron ground far beyond stadium to prevent void seams
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(360, 360),
    new THREE.MeshStandardMaterial({ color: '#0d2218', roughness: 0.96 })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.05;
  scene.add(outerGround);

  // Playable pitch turf plane (slightly wider/longer than chalk lines for green border)
  const { map: pitchMap, roughnessMap: pitchRough } = createPitchTexture(maxAnisotropy);
  disposables.push(pitchMap, pitchRough);
  const pitchMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH_WIDTH + 6.0, PITCH_LENGTH + 7.0),
    new THREE.MeshStandardMaterial({
      map: pitchMap,
      roughnessMap: pitchRough,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.16,
      color: 0xffffff,
    })
  );
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.receiveShadow = true;
  scene.add(pitchMesh);

  // Dark running-track apron surround
  const apronMat = new THREE.MeshStandardMaterial({ color: '#142235', roughness: 0.85, metalness: 0.05 });
  const apronConfigs: Array<[number, number, number, number]> = [
    [PITCH_WIDTH + 18, 5, 0, PITCH_HALF_L + 6],
    [PITCH_WIDTH + 18, 5, 0, -PITCH_HALF_L - 6],
    [5, PITCH_LENGTH + 18, PITCH_HALF_W + 5.5, 0],
    [5, PITCH_LENGTH + 18, -PITCH_HALF_W - 5.5, 0],
  ];
  for (const [w, d, x, z] of apronConfigs) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), apronMat);
    a.position.set(x, -0.02, z);
    a.receiveShadow = true;
    scene.add(a);
  }

  // LED perimeter ad boards
  const adTex = createAdBoardTexture(mode, maxAnisotropy);
  disposables.push(adTex);
  const adMat = new THREE.MeshStandardMaterial({
    map: adTex,
    emissive: mode === 'champions' ? '#173873' : '#113c26',
    emissiveIntensity: 0.55,
    roughness: 0.4,
  });
  const adLongGeo = new THREE.BoxGeometry(0.35, 1.0, PITCH_LENGTH + 8);
  const adShortGeo = new THREE.BoxGeometry(PITCH_WIDTH + 7, 1.0, 0.35);
  for (const sx of [-1, 1]) {
    const board = new THREE.Mesh(adLongGeo, adMat);
    board.position.set(sx * (PITCH_HALF_W + 3.8), 0.5, 0);
    scene.add(board);
  }
  for (const sz of [-1, 1]) {
    const board = new THREE.Mesh(adShortGeo, adMat);
    board.position.set(0, 0.5, sz * (PITCH_HALF_L + 4.4));
    scene.add(board);
  }

  // Corner flags
  const poleMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });
  const flagMat = new THREE.MeshStandardMaterial({
    color: '#facc15',
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.45, 6), poleMat);
      pole.position.set(sx * PITCH_HALF_W, 0.725, sz * PITCH_HALF_L);
      scene.add(pole);

      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.32), flagMat);
      flag.position.set(sx * PITCH_HALF_W + (sx > 0 ? -0.22 : 0.22), 1.28, sz * PITCH_HALF_L);
      scene.add(flag);
    }
  }

  // Tiered spectator stands + Roof canopy around all 4 sides
  const crowdTex = createCrowdTexture(maxAnisotropy);
  disposables.push(crowdTex);
  const crowdMat = new THREE.MeshStandardMaterial({
    map: crowdTex,
    roughness: 0.85,
    color: 0xffffff,
  });
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.88, metalness: 0.1 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.48, metalness: 0.42 });
  const trimLightMat = new THREE.MeshBasicMaterial({
    color: mode === 'champions' ? '#60a5fa' : '#facc15',
  });

  const buildStand = (length: number, x: number, z: number, rotY: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;

    // Concrete backing wall
    const back = new THREE.Mesh(new THREE.BoxGeometry(length, 13.5, 2.2), concreteMat);
    back.position.set(0, 6.75, 11.2);
    g.add(back);

    // Lower & upper crowd slope tiers
    const tier1 = new THREE.Mesh(new THREE.BoxGeometry(length - 0.5, 11.5, 5.2), crowdMat);
    tier1.rotation.x = -0.78;
    tier1.position.set(0, 4.2, 4.8);
    g.add(tier1);

    // Stadium roof overhang
    const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 1, 0.9, 13.5), roofMat);
    roof.position.set(0, 13.6, 5.8);
    g.add(roof);

    // Accent LED strip along roof fascia
    const strip = new THREE.Mesh(new THREE.BoxGeometry(length, 0.25, 0.25), trimLightMat);
    strip.position.set(0, 13.15, -0.95);
    g.add(strip);

    scene.add(g);
  };

  buildStand(PITCH_LENGTH + 18, PITCH_HALF_W + 7.8, 0, Math.PI / 2);
  buildStand(PITCH_LENGTH + 18, -PITCH_HALF_W - 7.8, 0, -Math.PI / 2);
  buildStand(PITCH_WIDTH + 16, 0, PITCH_HALF_L + 8.6, 0);
  buildStand(PITCH_WIDTH + 16, 0, -PITCH_HALF_L - 8.6, Math.PI);

  // Dark stadium corner enclosures so corners never expose empty sky gaps
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const corner = new THREE.Mesh(new THREE.BoxGeometry(10, 14, 10), concreteMat);
      corner.position.set(sx * (PITCH_HALF_W + 10.5), 7, sz * (PITCH_HALF_L + 11.2));
      scene.add(corner);
    }
  }

  // 4 Iconic corner floodlight towers
  const steelMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.42, metalness: 0.72 });
  const lampEmissiveMat = new THREE.MeshBasicMaterial({ color: '#fff8e7' });
  const towerPositions: Array<[number, number]> = [
    [PITCH_HALF_W + 9, PITCH_HALF_L + 10],
    [-PITCH_HALF_W - 9, PITCH_HALF_L + 10],
    [PITCH_HALF_W + 9, -PITCH_HALF_L - 10],
    [-PITCH_HALF_W - 9, -PITCH_HALF_L - 10],
  ];
  for (const [tx, tz] of towerPositions) {
    const tower = new THREE.Group();
    tower.position.set(tx, 0, tz);
    tower.lookAt(0, 6, 0);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.78, 28, 8), steelMat);
    mast.position.y = 14;
    tower.add(mast);

    const head = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 0.9), steelMat);
    head.position.set(0, 27.6, 0.3);
    head.rotation.x = 0.25;
    tower.add(head);

    const panel = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 2.6), lampEmissiveMat);
    panel.position.set(0, 27.5, 0.8);
    panel.rotation.x = 0.25;
    tower.add(panel);

    scene.add(tower);
  }

  // Goals: homeGoal defended at -Z (faces +Z), awayGoal attacked at +Z (faces -Z)
  const netTex = createNetTexture();
  disposables.push(netTex);
  const homeGoal = buildGoal(-PITCH_HALF_L, 1, netTex);
  const awayGoal = buildGoal(PITCH_HALF_L, -1, netTex);
  scene.add(homeGoal.group);
  scene.add(awayGoal.group);

  return { homeGoal, awayGoal, disposables };
}
