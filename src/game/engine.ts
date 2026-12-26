import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoccerAudio } from './audio';
import {
  buildFirstPersonBoots,
  buildPlayerRig,
  buildStadium,
  type GoalRig,
  type PlayerRig,
  updateGoalNetRipple,
} from './models';
import {
  BALL_RADIUS,
  checkGoalScored,
  clamp,
  computeAIStats,
  computeMagnusAcceleration,
  computeStaminaDelta,
  computeTacticalTarget,
  type FormationSlot,
  getFormationSlots,
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  lerp,
  MATCH_REAL_DURATION_SEC,
  normalizeAngle,
  PITCH_HALF_L,
  PITCH_HALF_W,
  PITCH_LENGTH,
  PITCH_WIDTH,
} from './rules';
import { getTeamById } from './teams';
import { createBallTexture, createContactShadowTexture } from './textures';
import type {
  AIStats,
  GameScreen,
  HudSnapshot,
  MatchStats,
  PlayerPosition,
  PossessionState,
  TeamData,
  TournamentMode,
} from './types';

interface ActorEntity {
  id: string;
  isHome: boolean;
  isHuman: boolean;
  slot: FormationSlot;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  rig: PlayerRig | null;
  stepPhase: number;
  decisionTimer: number;
  kickCooldown: number;
  diveTimer: number;
  diveDirX: number;
  tackleTimer: number;
  stamina: number;
}

interface Particle {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  color: THREE.Color;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onMatchEnd: (homeGoals: number, awayGoals: number, stats: MatchStats) => void;
}

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _vec3 = new THREE.Vector3();
const _scale3 = new THREE.Vector3();
const _euler = new THREE.Euler();

const MAX_PARTICLES = 96;

export class SoccerEngine {
  private container: HTMLElement;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private minimapCtx: CanvasRenderingContext2D | null = null;
  private callbacks: EngineCallbacks;
  private audio = new SoccerAudio();

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private isSoftwareGl = false;
  private maxAnisotropy = 1;

  private homeTeam: TeamData = getTeamById('rma');
  private awayTeam: TeamData = getTeamById('mci');
  private homeAI: AIStats = computeAIStats(this.homeTeam);
  private awayAI: AIStats = computeAIStats(this.awayTeam);
  private playerPosition: PlayerPosition = 'ST';
  private tournamentMode: TournamentMode = 'champions';

  private homeGoal: GoalRig | null = null;
  private awayGoal: GoalRig | null = null;
  private stadiumDisposables: Array<{ dispose: () => void }> = [];
  private shadowTex!: THREE.CanvasTexture;
  private ballTex!: THREE.CanvasTexture;
  private ballMesh!: THREE.Mesh;
  private ballShadow!: THREE.Mesh;
  private fpBoots!: { group: THREE.Group; leftFoot: THREE.Group; rightFoot: THREE.Group };

  private particles: Particle[] = [];
  private particleMesh!: THREE.InstancedMesh;
  private particleCursor = 0;

  private actors: ActorEntity[] = [];
  private humanActor!: ActorEntity;
  private carrierId: string | null = null;
  private lastTouchedBy: string | null = null;
  private lastTeammatePasserId: string | null = null;

  // Ball state
  private ball = {
    x: 0,
    y: BALL_RADIUS,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0, // Magnus lateral curve spin
    freeTimer: 0,
  };

  // Camera & player look state
  private camYaw = 0; // 0 looks toward +Z (away goal)
  private camPitch = -0.22;
  private camShake = 0;
  private hitstopTimer = 0;
  private kickAnimTimer = 0;
  private kickFootSide = 1;
  private titleTourTime = 0;
  private currentFov = 68;

  // Match state
  private screen: GameScreen = 'title';
  private homeScore = 0;
  private awayScore = 0;
  private matchSeconds = 0;
  private goalCelebrationTimer = 0;
  private bannerText: string | null = null;
  private bannerKind: 'goal' | 'info' | 'save' | 'danger' | null = null;
  private bannerTimer = 0;
  private scoreFlash: 'home' | 'away' | null = null;
  private scoreFlashTimer = 0;
  private callForPassTimer = 0;
  private teamPressTimer = 0;
  private knockOnTimer = 0;
  private stats: MatchStats = {
    goals: 0,
    assists: 0,
    shotsOnTarget: 0,
    passesCompleted: 0,
    passesAttempted: 0,
    tacklesWon: 0,
  };

  // Input state (unified touch + keyboard/mouse)
  private keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;
  private touchSprint = false;
  private shotCharging = false;
  private shotCharge = 0;
  private footstepTimer = 0;
  private hudEmitTimer = 0;
  private lastPossession: PossessionState = 'loose';

  private frameId = 0;
  private lastFrameTime = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private renderBound = false;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.initThree();
    this.buildSceneObjects();
    this.bindWindowEvents();
    this.lastFrameTime = performance.now();
    this.startLoop();
  }

  public setMinimapCanvas(canvas: HTMLCanvasElement | null): void {
    this.minimapCanvas = canvas;
    this.minimapCtx = canvas ? canvas.getContext('2d') : null;
  }

  public isMuted(): boolean {
    return this.audio.isMuted();
  }

  public toggleMute(): boolean {
    this.audio.unlock();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    return next;
  }

  public configureMatch(
    mode: TournamentMode,
    homeTeam: TeamData,
    awayTeam: TeamData,
    position: PlayerPosition
  ): void {
    const modeChanged = mode !== this.tournamentMode;
    this.tournamentMode = mode;
    this.homeTeam = homeTeam;
    this.awayTeam = awayTeam;
    this.playerPosition = position;
    this.homeAI = computeAIStats(homeTeam);
    this.awayAI = computeAIStats(awayTeam);

    if (modeChanged) {
      this.rebuildStadium();
    }
    this.rebuildActors();
    this.resetKickoff('home');
  }

  public startMatch(): void {
    this.audio.unlock();
    this.audio.setAmbientActive(true);
    this.homeScore = 0;
    this.awayScore = 0;
    this.matchSeconds = 0;
    this.goalCelebrationTimer = 0;
    this.callForPassTimer = 0;
    this.teamPressTimer = 0;
    this.shotCharging = false;
    this.shotCharge = 0;
    this.scoreFlash = null;
    this.stats = {
      goals: 0,
      assists: 0,
      shotsOnTarget: 0,
      passesCompleted: 0,
      passesAttempted: 0,
      tacklesWon: 0,
    };
    this.rebuildActors();
    this.resetKickoff('home');
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.touchSprint = false;
    this.screen = 'playing';
    this.fpBoots.group.visible = true;
    this.showBanner('GIAO BÓNG · CHÚC MAY MẮN!', 'info', 2.1);
    this.audio.playWhistle('kickoff');
    this.emitHud();
  }

  public setScreen(screen: GameScreen): void {
    this.screen = screen;
    this.audio.setAmbientActive(screen === 'playing');
    if (screen !== 'playing') {
      this.shotCharging = false;
      this.shotCharge = 0;
      this.keys.clear();
      this.joyX = 0;
      this.joyY = 0;
      this.touchSprint = false;
    }
    this.fpBoots.group.visible = screen === 'playing' || screen === 'paused';
  }

  // ---- Touch & Control APIs called from React HUD ----
  public setJoystick(x: number, y: number): void {
    this.joyX = clamp(x, -1, 1);
    this.joyY = clamp(y, -1, 1);
  }

  public setSprint(active: boolean): void {
    this.touchSprint = active;
  }

  public rotateLook(deltaX: number, deltaY: number): void {
    if (this.screen !== 'playing') return;
    const sens = 0.0046;
    this.camYaw = normalizeAngle(this.camYaw - deltaX * sens);
    this.camPitch = clamp(this.camPitch - deltaY * sens * 0.72, -0.58, 0.36);
  }

  public triggerGroundPass(): void {
    if (this.screen !== 'playing' || this.goalCelebrationTimer > 0) return;
    this.audio.unlock();
    if (this.carrierId === this.humanActor.id) {
      this.performPlayerPass(false);
    } else {
      this.triggerCallForPass();
    }
  }

  public triggerThroughBall(): void {
    if (this.screen !== 'playing' || this.goalCelebrationTimer > 0) return;
    this.audio.unlock();
    if (this.carrierId === this.humanActor.id) {
      this.performPlayerPass(true);
    } else {
      this.triggerTeamPress();
    }
  }

  public triggerKnockOn(): void {
    if (this.screen !== 'playing' || this.goalCelebrationTimer > 0) return;
    if (this.carrierId !== this.humanActor.id) return;
    this.audio.unlock();
    if (this.humanActor.stamina < 10) return;
    const fx = Math.sin(this.camYaw);
    const fz = Math.cos(this.camYaw);
    this.ball.vx = fx * 12.2;
    this.ball.vz = fz * 12.2;
    this.ball.vy = 0.5;
    this.ball.spin = 0;
    this.ball.freeTimer = 0.25;
    this.carrierId = null;
    this.knockOnTimer = 0.55;
    this.humanActor.stamina = Math.max(0, this.humanActor.stamina - 9);
    this.kickAnimTimer = 0.22;
    this.audio.playKick(0.38);
    this.spawnParticles(this.ball.x, 0.12, this.ball.z, 6, '#38bdf8', 3.5);
  }

  public startShotCharge(): void {
    if (this.screen !== 'playing' || this.goalCelebrationTimer > 0) return;
    this.audio.unlock();
    if (this.carrierId === this.humanActor.id || this.distanceToBall(this.humanActor) < 1.85) {
      this.shotCharging = true;
      this.shotCharge = 0.18;
    } else {
      this.triggerTackle();
    }
  }

  public releaseShotCharge(): void {
    if (!this.shotCharging) return;
    this.shotCharging = false;
    const power = clamp(this.shotCharge, 0.22, 1.0);
    this.shotCharge = 0;
    if (this.screen !== 'playing' || this.goalCelebrationTimer > 0) return;
    if (this.carrierId === this.humanActor.id || this.distanceToBall(this.humanActor) < 2.2) {
      this.performPlayerShot(power);
    }
  }

  public triggerCallForPass(): void {
    if (this.screen !== 'playing' || this.goalCelebrationTimer > 0) return;
    this.audio.unlock();
    this.callForPassTimer = 3.0;
    this.audio.playCallPass();
    this.showBanner('XIN BÓNG!', 'info', 1.15);
    const carrier = this.actors.find((a) => a.id === this.carrierId);
    if (carrier && carrier.isHome && !carrier.isHuman) {
      // Teammate immediately considers passing to player!
      carrier.decisionTimer = Math.min(carrier.decisionTimer, 0.08);
    }
  }

  public triggerTeamPress(): void {
    if (this.screen !== 'playing' || this.goalCelebrationTimer > 0) return;
    this.audio.unlock();
    this.teamPressTimer = 4.2;
    this.showBanner('ÁP SÁT TOÀN ĐỘI!', 'info', 1.2);
  }

  public triggerTackle(): void {
    if (this.screen !== 'playing' || this.goalCelebrationTimer > 0) return;
    if (this.humanActor.tackleTimer > 0) return;
    this.audio.unlock();
    this.humanActor.tackleTimer = 0.5;
    this.kickAnimTimer = 0.28;
    const fx = Math.sin(this.camYaw);
    const fz = Math.cos(this.camYaw);
    this.humanActor.vx = fx * 9.5;
    this.humanActor.vz = fz * 9.5;
    this.audio.playTackle();
    this.spawnParticles(this.humanActor.x + fx * 0.6, 0.1, this.humanActor.z + fz * 0.6, 10, '#4ade80', 4.5);

    const carrier = this.actors.find((a) => a.id === this.carrierId);
    if (carrier && !carrier.isHome && this.distanceBetween(this.humanActor, carrier) < 2.35) {
      this.carrierId = this.humanActor.id;
      this.lastTouchedBy = this.humanActor.id;
      carrier.kickCooldown = 0.85;
      this.stats.tacklesWon++;
      this.hitstopTimer = 0.04;
      this.camShake = 0.28;
      this.showBanner('CƯỚP BÓNG!', 'info', 1.1);
    } else if (!this.carrierId && this.distanceToBall(this.humanActor) < 2.15) {
      this.carrierId = this.humanActor.id;
      this.lastTouchedBy = this.humanActor.id;
      this.showBanner('GIỮ BÓNG!', 'info', 0.9);
    }
  }

  // ---- Initialization ----
  private initThree(): void {
    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 1);

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#070d16');
    this.scene.fog = new THREE.FogExp2('#0a1526', 0.0082);

    // Zero-dependency procedural Studio Environment Map (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Warm key floodlight + cool night sky hemisphere fill + rim accent
    const hemi = new THREE.HemisphereLight('#78a8f0', '#0e2416', 0.42);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff2d6', 1.48);
    keyLight.position.set(28, 42, 22);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -40;
    keyLight.shadow.camera.right = 40;
    keyLight.shadow.camera.top = 42;
    keyLight.shadow.camera.bottom = -42;
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 110;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#7ec8ff', 0.65);
    rimLight.position.set(-28, 26, -34);
    this.scene.add(rimLight);

    // Camera (First-Person Soccer: slightly wider FOV for peripheral awareness on phones)
    this.camera = new THREE.PerspectiveCamera(this.currentFov, w / Math.max(1, h), 0.1, 240);
    this.scene.add(this.camera);

    // WebGL context safety
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());

    if (!this.isSoftwareGl) {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
  }

  private buildSceneObjects(): void {
    this.shadowTex = createContactShadowTexture();
    this.ballTex = createBallTexture(this.maxAnisotropy);

    // Soccer ball
    const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 18, 16);
    const ballMat = new THREE.MeshStandardMaterial({
      map: this.ballTex,
      roughness: 0.34,
      metalness: 0.06,
      color: 0xffffff,
    });
    this.ballMesh = new THREE.Mesh(ballGeo, ballMat);
    this.ballMesh.castShadow = true;
    this.ballMesh.position.set(0, BALL_RADIUS, 0);
    this.scene.add(this.ballMesh);

    this.ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_RADIUS * 1.45, 16),
      new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.6,
      })
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.02;
    this.scene.add(this.ballShadow);

    // Instanced particle ring buffer (turf spray + confetti)
    const pGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        color: new THREE.Color('#ffffff'),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, new THREE.Color('#ffffff'));
    }

    this.rebuildStadium();
    this.rebuildActors();
    this.resetKickoff('home');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private rebuildStadium(): void {
    // Clear previous goals if any
    if (this.homeGoal) this.scene.remove(this.homeGoal.group);
    if (this.awayGoal) this.scene.remove(this.awayGoal.group);
    for (const d of this.stadiumDisposables) d.dispose();
    this.stadiumDisposables = [];

    const stadium = buildStadium(this.scene, this.tournamentMode, this.maxAnisotropy);
    this.homeGoal = stadium.homeGoal;
    this.awayGoal = stadium.awayGoal;
    this.stadiumDisposables = stadium.disposables;
  }

  private rebuildActors(): void {
    for (const a of this.actors) {
      if (a.rig) this.scene.remove(a.rig.group);
    }
    this.actors = [];

    // Rebuild first-person boots matching user team colors
    if (this.fpBoots) {
      this.scene.remove(this.fpBoots.group);
    }
    this.fpBoots = buildFirstPersonBoots(this.homeTeam);
    this.fpBoots.group.visible = this.screen === 'playing' || this.screen === 'paused';
    this.scene.add(this.fpBoots.group);

    // Home team (human + 6 AI)
    const homeSlots = getFormationSlots(true, this.playerPosition);
    this.humanActor = {
      id: 'human',
      isHome: true,
      isHuman: true,
      slot: homeSlots.playerSlot,
      x: homeSlots.playerSlot.baseX,
      z: homeSlots.playerSlot.baseZ,
      vx: 0,
      vz: 0,
      yaw: 0,
      rig: null,
      stepPhase: 0,
      decisionTimer: 0,
      kickCooldown: 0,
      diveTimer: 0,
      diveDirX: 0,
      tackleTimer: 0,
      stamina: 100,
    };
    this.actors.push(this.humanActor);

    homeSlots.aiSlots.forEach((slot, idx) => {
      const rig = buildPlayerRig(this.homeTeam, slot.role === 'GK', this.shadowTex);
      this.scene.add(rig.group);
      this.actors.push({
        id: `home_${idx}`,
        isHome: true,
        isHuman: false,
        slot,
        x: slot.baseX,
        z: slot.baseZ,
        vx: 0,
        vz: 0,
        yaw: 0,
        rig,
        stepPhase: Math.random() * Math.PI * 2,
        decisionTimer: 0.2 + Math.random() * 0.25,
        kickCooldown: 0,
        diveTimer: 0,
        diveDirX: 0,
        tackleTimer: 0,
        stamina: 100,
      });
    });

    // Away team (7 AI)
    const awaySlots = getFormationSlots(false);
    awaySlots.aiSlots.forEach((slot, idx) => {
      const rig = buildPlayerRig(this.awayTeam, slot.role === 'GK', this.shadowTex);
      this.scene.add(rig.group);
      this.actors.push({
        id: `away_${idx}`,
        isHome: false,
        isHuman: false,
        slot,
        x: slot.baseX,
        z: slot.baseZ,
        vx: 0,
        vz: 0,
        yaw: Math.PI,
        rig,
        stepPhase: Math.random() * Math.PI * 2,
        decisionTimer: 0.2 + Math.random() * 0.25,
        kickCooldown: 0,
        diveTimer: 0,
        diveDirX: 0,
        tackleTimer: 0,
        stamina: 100,
      });
    });
  }

  private resetKickoff(kickoffTeam: 'home' | 'away'): void {
    this.ball.x = 0;
    this.ball.y = BALL_RADIUS;
    this.ball.z = 0;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.spin = 0;
    this.ball.freeTimer = 0;
    this.lastTouchedBy = null;
    this.lastTeammatePasserId = null;

    for (const a of this.actors) {
      a.x = a.slot.baseX;
      // Keep everyone on their own half for kickoff
      if (a.isHome) a.z = Math.min(-3.8, a.slot.baseZ * 0.65);
      else a.z = Math.max(3.8, a.slot.baseZ * 0.65);
      if (a.slot.role === 'GK') a.z = a.isHome ? -PITCH_HALF_L + 2.4 : PITCH_HALF_L - 2.4;
      a.vx = 0;
      a.vz = 0;
      a.yaw = a.isHome ? 0 : Math.PI;
      a.diveTimer = 0;
      a.tackleTimer = 0;
      a.kickCooldown = 0.25;
      if (a.rig) {
        a.rig.group.position.set(a.x, 0, a.z);
        a.rig.group.rotation.y = a.yaw;
        a.rig.group.visible = true;
      }
    }

    // Place user close enough to action with open sightline straight toward opponent goal (+Z)
    if (kickoffTeam === 'home') {
      this.humanActor.x = this.playerPosition === 'RW' ? 8 : 0;
      this.humanActor.z = this.playerPosition === 'ST' ? -1.1 : -3.8;
      // Guarantee NO teammate ever spawns directly in front of the human camera
      for (const a of this.actors) {
        if (a.isHuman || !a.isHome) continue;
        if (Math.hypot(a.x - this.humanActor.x, a.z - this.humanActor.z) < 4.0) {
          a.x = a.x >= 0 ? -6.5 : 6.5;
          a.z = Math.min(a.z, -5.5);
        }
      }
      this.carrierId = this.playerPosition === 'ST' ? this.humanActor.id : null;
      if (!this.carrierId) {
        const st = this.actors.find((a) => a.isHome && !a.isHuman && a.slot.role === 'ST');
        if (st) {
          st.x = 0;
          st.z = -0.8;
          this.carrierId = st.id;
        }
      }
    } else {
      const oppSt = this.actors.find((a) => !a.isHome && a.slot.role === 'ST');
      if (oppSt) {
        oppSt.x = 0;
        oppSt.z = 1.4;
        this.carrierId = oppSt.id;
      }
    }

    this.camYaw = 0; // face +Z (away goal)
    this.camPitch = -0.22;
  }

  private bindWindowEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleBlur);
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.touchSprint = false;
    this.shotCharging = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      if (this.screen === 'playing') e.preventDefault();
    }
    this.keys.add(code);

    if (this.screen !== 'playing') return;
    if (code === 'Space' || code === 'KeyJ') {
      if (!e.repeat) this.startShotCharge();
    } else if (code === 'KeyF' || code === 'KeyK') {
      if (!e.repeat) this.triggerGroundPass();
    } else if (code === 'KeyG' || code === 'KeyL') {
      if (!e.repeat) this.triggerThroughBall();
    } else if (code === 'KeyH') {
      if (!e.repeat) this.triggerKnockOn();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.keys.delete(code);
    if (code === 'Space' || code === 'KeyJ') {
      this.releaseShotCharge();
    }
  };

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.update(dt);
      this.renderer.render(this.scene, this.camera);
      this.drawMinimap();

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    if (this.isSoftwareGl) {
      this.frameId = requestAnimationFrame(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  // ---- Simulation Tick ----
  private update(dt: number): void {
    // Always update net ripples & particles smoothly
    if (this.homeGoal) updateGoalNetRipple(this.homeGoal, dt);
    if (this.awayGoal) updateGoalNetRipple(this.awayGoal, dt);
    this.updateParticles(dt);

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.bannerText = null;
        this.bannerKind = null;
      }
    }
    if (this.scoreFlashTimer > 0) {
      this.scoreFlashTimer -= dt;
      if (this.scoreFlashTimer <= 0) this.scoreFlash = null;
    }

    if (this.screen === 'title') {
      this.titleTourTime += dt * 0.22;
      const r = 34;
      this.camera.position.set(Math.sin(this.titleTourTime) * r, 15.5, Math.cos(this.titleTourTime) * r * 0.85);
      this.camera.lookAt(0, 1.5, 4);
      this.updateActorVisuals(dt, true);
      return;
    }

    if (this.screen === 'paused' || this.screen === 'gameover') {
      this.updateFirstPersonCamera(dt, false);
      return;
    }

    // Hitstop pauses physics briefly for crunchy tackles/shots while camera shake continues
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateFirstPersonCamera(dt, false);
      return;
    }

    // Shot charge meter accumulation
    if (this.shotCharging) {
      this.shotCharge = Math.min(1, this.shotCharge + dt * 1.15);
    }

    if (this.callForPassTimer > 0) this.callForPassTimer -= dt;
    if (this.teamPressTimer > 0) this.teamPressTimer -= dt;
    if (this.knockOnTimer > 0) this.knockOnTimer -= dt;
    if (this.kickAnimTimer > 0) this.kickAnimTimer -= dt;

    // Goal celebration freeze beat before next kickoff
    if (this.goalCelebrationTimer > 0) {
      this.goalCelebrationTimer -= dt;
      this.updateBallPhysics(dt, true);
      this.updateActorVisuals(dt, true);
      this.updateFirstPersonCamera(dt, false);
      if (this.goalCelebrationTimer <= 0) {
        const concedingTeam = this.scoreFlash === 'home' ? 'away' : 'home';
        this.resetKickoff(concedingTeam);
        this.audio.playWhistle('kickoff');
      }
      this.hudEmitTimer += dt;
      if (this.hudEmitTimer >= 0.1) {
        this.hudEmitTimer = 0;
        this.emitHud();
      }
      return;
    }

    // Match timer
    this.matchSeconds += dt;
    if (this.matchSeconds >= MATCH_REAL_DURATION_SEC) {
      this.matchSeconds = MATCH_REAL_DURATION_SEC;
      this.audio.playWhistle('fulltime');
      this.audio.setAmbientActive(false);
      this.screen = 'gameover';
      this.emitHud();
      this.callbacks.onMatchEnd(this.homeScore, this.awayScore, { ...this.stats });
      return;
    }

    // Desktop keyboard turn (Q/E)
    if (this.keys.has('KeyQ')) this.camYaw = normalizeAngle(this.camYaw + dt * 2.1);
    if (this.keys.has('KeyE')) this.camYaw = normalizeAngle(this.camYaw - dt * 2.1);

    this.updateHumanPlayer(dt);
    this.updateAIActors(dt);
    this.updateBallPhysics(dt, false);
    this.updatePossessionPickup();
    this.updateActorVisuals(dt, false);
    this.resolveActorSeparations();
    this.updateFirstPersonCamera(dt, true);

    this.hudEmitTimer += dt;
    const poss = this.getPossessionState();
    if (this.hudEmitTimer >= 0.1 || poss !== this.lastPossession) {
      this.hudEmitTimer = 0;
      this.lastPossession = poss;
      this.emitHud();
    }
  }

  private updateHumanPlayer(dt: number): void {
    const p = this.humanActor;
    if (p.kickCooldown > 0) p.kickCooldown -= dt;

    if (p.tackleTimer > 0) {
      p.tackleTimer -= dt;
      p.x = clamp(p.x + p.vx * dt, -PITCH_HALF_W + 0.6, PITCH_HALF_W - 0.6);
      p.z = clamp(p.z + p.vz * dt, -PITCH_HALF_L + 0.6, PITCH_HALF_L - 0.6);
      p.vx *= 1 - dt * 4.5;
      p.vz *= 1 - dt * 4.5;
      return;
    }

    // Combine touch joystick + WASD/Arrows
    let inX = this.joyX;
    let inY = this.joyY; // negative Y on screen = forward
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inY -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inY += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inX += 1;

    const mag = Math.hypot(inX, inY);
    const isMoving = mag > 0.1;
    if (mag > 1) {
      inX /= mag;
      inY /= mag;
    }

    const wantSprint = this.touchSprint || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const isSprinting = wantSprint && isMoving && p.stamina > 4;
    const isHoldingBall = this.carrierId === p.id;

    // Speed scales slightly with home team's pace / knock-on burst
    const baseSpeed = isHoldingBall ? this.homeAI.speed * 0.96 : this.homeAI.speed * 1.04;
    const sprintSpeed = isHoldingBall ? this.homeAI.sprintSpeed * 0.95 : this.homeAI.sprintSpeed * 1.06;
    const targetSpeed = (isSprinting ? sprintSpeed : baseSpeed) * (this.knockOnTimer > 0 ? 1.18 : 1) * Math.min(1, mag);

    // Move relative to first-person look yaw
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    // Forward = (sinY, cosY), Right = (-cosY, sinY)
    const dirX = -inY * sinY + inX * -cosY;
    const dirZ = -inY * cosY + inX * sinY;

    const targetVx = isMoving ? dirX * targetSpeed : 0;
    const targetVz = isMoving ? dirZ * targetSpeed : 0;
    const accel = 1 - Math.exp(-10 * dt);
    p.vx = lerp(p.vx, targetVx, accel);
    p.vz = lerp(p.vz, targetVz, accel);

    p.x = clamp(p.x + p.vx * dt, -PITCH_HALF_W + 0.65, PITCH_HALF_W - 0.65);
    p.z = clamp(p.z + p.vz * dt, -PITCH_HALF_L + 0.65, PITCH_HALF_L - 0.65);
    p.yaw = this.camYaw;

    // Stamina update
    p.stamina = clamp(p.stamina + computeStaminaDelta(isSprinting, isMoving, dt), 0, 100);

    // Distance-synced stride bob & footstep audio
    const speed = Math.hypot(p.vx, p.vz);
    if (speed > 0.35) {
      p.stepPhase += speed * dt * 2.15;
      this.footstepTimer += dt * (isSprinting ? 1.45 : 1.0);
      if (this.footstepTimer > 0.34) {
        this.footstepTimer = 0;
        this.audio.playFootstep(isSprinting);
      }
    }
  }

  private updateAIActors(dt: number): void {
    const carrier = this.actors.find((a) => a.id === this.carrierId) ?? null;

    // Determine single closest presser per team (prevents unrealistic 6-player swarming)
    let closestHomePresser: ActorEntity | null = null;
    let closestHomeDist = Infinity;
    let closestAwayPresser: ActorEntity | null = null;
    let closestAwayDist = Infinity;

    for (const a of this.actors) {
      if (a.isHuman || a.slot.role === 'GK') continue;
      const d = this.distanceToBall(a);
      if (a.isHome && d < closestHomeDist) {
        closestHomeDist = d;
        closestHomePresser = a;
      } else if (!a.isHome && d < closestAwayDist) {
        closestAwayDist = d;
        closestAwayPresser = a;
      }
    }

    for (const a of this.actors) {
      if (a.isHuman) continue;
      if (a.kickCooldown > 0) a.kickCooldown -= dt;
      if (a.decisionTimer > 0) a.decisionTimer -= dt;

      const ai = a.isHome ? this.homeAI : this.awayAI;
      const attackDir = a.isHome ? 1 : -1;
      const goalZ = a.isHome ? PITCH_HALF_L : -PITCH_HALF_L;
      const ownGoalZ = -goalZ;

      // ---------- GOALKEEPER ----------
      if (a.slot.role === 'GK') {
        if (a.diveTimer > 0) {
          a.diveTimer -= dt;
          a.x = clamp(a.x + a.diveDirX * (5.2 + ai.gkReaction * 2.4) * dt, -GOAL_HALF_W + 0.3, GOAL_HALF_W - 0.3);
          continue;
        }
        // GK holding ball: clears or passes to open teammate
        if (carrier && carrier.id === a.id) {
          a.vx = 0;
          a.vz = 0;
          if (a.decisionTimer <= 0) {
            this.performAIPass(a, ai, a.isHome && this.callForPassTimer > 0);
            a.decisionTimer = 0.8;
          }
          continue;
        }
        // Predict incoming shot crossing goal line
        const movingTowardOwnGoal = a.isHome ? this.ball.vz < -7 : this.ball.vz > 7;
        let targetX = clamp(this.ball.x * 0.68, -GOAL_HALF_W + 0.45, GOAL_HALF_W - 0.45);
        if (movingTowardOwnGoal) {
          const distZ = Math.abs(this.ball.z - ownGoalZ);
          const timeToGoal = distZ / Math.max(1, Math.abs(this.ball.vz));
          if (timeToGoal < 1.15) {
            const predX = this.ball.x + this.ball.vx * timeToGoal;
            // Higher-OVR GKs predict more cleanly
            targetX = clamp(lerp(this.ball.x, predX, ai.gkReaction), -GOAL_HALF_W + 0.35, GOAL_HALF_W - 0.35);
            if (Math.abs(predX - a.x) > 0.7 && timeToGoal < 0.45 && Math.abs(predX) < GOAL_HALF_W + 0.6) {
              a.diveTimer = 0.42;
              a.diveDirX = Math.sign(predX - a.x);
            }
          }
        }
        const targetZ = ownGoalZ + attackDir * 1.45;
        this.steerActor(a, targetX, targetZ, ai.speed * 0.92, dt);
        a.yaw = Math.atan2(this.ball.x - a.x, this.ball.z - a.z);
        continue;
      }

      // ---------- BALL CARRIER AI ----------
      if (carrier && carrier.id === a.id) {
        // Immediate check if human called for pass!
        if (a.isHome && this.callForPassTimer > 0 && a.decisionTimer <= 0.12) {
          this.performAIPass(a, ai, true);
          this.callForPassTimer = 0;
          a.decisionTimer = ai.decisionInterval + 0.4;
          continue;
        }

        // Dribble toward opponent goal while weaving around nearest defender
        let tx = 0;
        let tz = goalZ;
        const nearestOpp = this.findNearestOpponent(a);
        const oppDist = nearestOpp ? this.distanceBetween(a, nearestOpp) : 99;
        if (nearestOpp && oppDist < 4.5) {
          tx = clamp(a.x + (a.x > nearestOpp.x ? 4.5 : -4.5), -PITCH_HALF_W + 3, PITCH_HALF_W - 3);
          tz = a.z + attackDir * 5.0;
        }
        this.steerActor(a, tx, tz, ai.speed * 0.92, dt);

        if (a.decisionTimer <= 0) {
          a.decisionTimer = ai.decisionInterval + Math.random() * 0.35;
          const distToGoal = Math.hypot(a.x, goalZ - a.z);
          if (distToGoal < 19.5 && Math.random() < 0.58 + ai.shotAccuracy * 0.25) {
            this.performAIShot(a, ai, goalZ);
          } else if (a.isHome && this.callForPassTimer > 0) {
            this.performAIPass(a, ai, true);
            this.callForPassTimer = 0;
          } else if (oppDist < 3.6 || Math.random() < 0.32) {
            this.performAIPass(a, ai, false);
          }
        }
        continue;
      }

      // ---------- DEFENDING / PRESSING / CHASING LOOSE BALL ----------
      const teamHasBall = carrier ? carrier.isHome === a.isHome : false;
      const isPresser =
        (a.isHome && a === closestHomePresser) ||
        (!a.isHome && a === closestAwayPresser) ||
        (a.isHome && this.teamPressTimer > 0 && this.distanceToBall(a) < 15);

      if (!carrier && isPresser) {
        this.steerActor(a, this.ball.x, this.ball.z, ai.sprintSpeed * 0.94, dt);
        continue;
      }

      if (!teamHasBall && carrier && isPresser) {
        const pressBoost = a.isHome && this.teamPressTimer > 0 ? 1.05 : 0.78 + ai.pressAggression * 0.26;
        this.steerActor(a, carrier.x, carrier.z, ai.sprintSpeed * pressBoost, dt);

        // AI tackle attempt scaled by Defense/OVR
        const distC = this.distanceBetween(a, carrier);
        if (distC < ai.interceptionRadius * 1.08 && a.kickCooldown <= 0 && carrier.kickCooldown <= 0) {
          if (Math.random() < (0.015 + ai.pressAggression * 0.04) * (dt * 60)) {
            this.carrierId = a.id;
            this.lastTouchedBy = a.id;
            carrier.kickCooldown = 0.75;
            a.kickCooldown = 0.5;
            this.audio.playTackle();
            if (carrier.isHuman) {
              this.camShake = 0.22;
              this.showBanner('MẤT BÓNG!', 'danger', 1.0);
            }
          }
        }
        continue;
      }

      // ---------- TACTICAL FORMATION POSITIONING ----------
      const tac = computeTacticalTarget(a.slot, a.isHome, this.ball.x, this.ball.z, teamHasBall);
      this.steerActor(a, tac.x, tac.z, ai.speed * 0.94, dt);
    }
  }

  private steerActor(a: ActorEntity, tx: number, tz: number, maxSpeed: number, dt: number): void {
    const dx = tx - a.x;
    const dz = tz - a.z;
    const dist = Math.hypot(dx, dz);
    let tvx = 0;
    let tvz = 0;
    if (dist > 0.35) {
      const sp = Math.min(maxSpeed, dist * 3.0);
      tvx = (dx / dist) * sp;
      tvz = (dz / dist) * sp;
    }
    const accel = 1 - Math.exp(-7.5 * dt);
    a.vx = lerp(a.vx, tvx, accel);
    a.vz = lerp(a.vz, tvz, accel);
    a.x = clamp(a.x + a.vx * dt, -PITCH_HALF_W + 0.7, PITCH_HALF_W - 0.7);
    a.z = clamp(a.z + a.vz * dt, -PITCH_HALF_L + 0.7, PITCH_HALF_L - 0.7);

    const speed = Math.hypot(a.vx, a.vz);
    if (speed > 0.3) {
      const targetYaw = Math.atan2(a.vx, a.vz);
      a.yaw = a.yaw + normalizeAngle(targetYaw - a.yaw) * Math.min(1, dt * 8);
      a.stepPhase += speed * dt * 2.1;
    }
  }

  private performPlayerPass(isThrough: boolean): void {
    const p = this.humanActor;
    const lookX = Math.sin(this.camYaw);
    const lookZ = Math.cos(this.camYaw);

    // Find best teammate biased along player look direction
    let best: ActorEntity | null = null;
    let bestScore = -999;
    for (const a of this.actors) {
      if (!a.isHome || a.isHuman) continue;
      const dx = a.x - p.x;
      const dz = a.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.8) continue;
      const dot = (dx * lookX + dz * lookZ) / dist;
      const score = dot * 2.4 - dist * 0.045 + (isThrough && a.z > p.z ? 0.8 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = a;
      }
    }

    let targetX = p.x + lookX * (isThrough ? 14 : 9);
    let targetZ = p.z + lookZ * (isThrough ? 14 : 9);
    if (best) {
      const lead = isThrough ? 4.2 : 0.7;
      targetX = best.x + best.vx * 0.45;
      targetZ = best.z + lead + best.vz * 0.45;
    }

    const dx = targetX - this.ball.x;
    const dz = targetZ - this.ball.z;
    const dist = Math.hypot(dx, dz);
    const speed = isThrough ? clamp(13 + dist * 0.42, 13, 21) : clamp(11 + dist * 0.35, 11, 18.5);
    const errSpread = (1 - this.homeAI.passAccuracy) * 0.09;
    const ang = Math.atan2(dx, dz) + (Math.random() - 0.5) * errSpread;

    this.ball.vx = Math.sin(ang) * speed;
    this.ball.vz = Math.cos(ang) * speed;
    this.ball.vy = isThrough ? 1.8 : 0.5;
    this.ball.spin = 0;
    this.ball.freeTimer = 0.25;
    this.carrierId = null;
    this.lastTouchedBy = p.id;
    this.lastTeammatePasserId = p.id;
    p.kickCooldown = 0.42;
    this.kickAnimTimer = 0.24;
    this.kickFootSide *= -1;
    this.stats.passesAttempted++;
    this.audio.playKick(isThrough ? 0.72 : 0.5);
    this.spawnParticles(this.ball.x, 0.12, this.ball.z, 6, '#e2e8f0', 3.5);
  }

  private performPlayerShot(power: number): void {
    const p = this.humanActor;
    const lookX = Math.sin(this.camYaw);
    const lookZ = Math.cos(this.camYaw);

    // Slight curl assist toward far corner of away goal (+Z) for super satisfying curve shots
    let spin = 0;
    if (this.ball.z > -8) {
      const aimOffsetX = lookX * 14;
      spin = clamp((this.ball.x > 0 ? 1 : -1) * power * 2.1 - aimOffsetX * 0.05, -2.8, 2.8);
    }

    const basePow = this.homeAI.shotPower * (0.68 + power * 0.55);
    const err = (1 - this.homeAI.shotAccuracy) * 0.055;
    const ang = Math.atan2(lookX, lookZ) + (Math.random() - 0.5) * err;

    this.ball.vx = Math.sin(ang) * basePow;
    this.ball.vz = Math.cos(ang) * basePow;
    this.ball.vy = 1.6 + power * 4.1;
    this.ball.spin = spin;
    this.ball.freeTimer = 0.26;
    this.carrierId = null;
    this.lastTouchedBy = p.id;
    p.kickCooldown = 0.5;
    this.kickAnimTimer = 0.3;
    this.kickFootSide = 1;
    this.camShake = 0.16 + power * 0.24;
    this.hitstopTimer = power > 0.65 ? 0.035 : 0;

    // Count shot on target if aimed generally toward away goal
    if (Math.cos(ang) > 0.4 && Math.abs(this.ball.x + (Math.sin(ang) / Math.max(0.1, Math.cos(ang))) * (PITCH_HALF_L - this.ball.z)) < GOAL_HALF_W + 1.2) {
      this.stats.shotsOnTarget++;
    }

    this.audio.playKick(0.75 + power * 0.25);
    this.spawnParticles(this.ball.x, 0.15, this.ball.z, 12, '#facc15', 5.2);
  }

  private performAIPass(actor: ActorEntity, ai: AIStats, passToHuman: boolean): void {
    let target: ActorEntity | null = null;
    if (passToHuman && actor.isHome) {
      target = this.humanActor;
    } else {
      let bestScore = -999;
      for (const t of this.actors) {
        if (t.isHome !== actor.isHome || t.id === actor.id || t.slot.role === 'GK') continue;
        const d = this.distanceBetween(actor, t);
        if (d < 3.5 || d > 28) continue;
        const forward = actor.isHome ? t.z - actor.z : actor.z - t.z;
        const score = forward * 0.35 - Math.abs(d - 11) * 0.2 + Math.random() * 4;
        if (score > bestScore) {
          bestScore = score;
          target = t;
        }
      }
    }

    if (!target) {
      this.performAIShot(actor, ai, actor.isHome ? PITCH_HALF_L : -PITCH_HALF_L);
      return;
    }

    const dx = target.x + target.vx * 0.35 - this.ball.x;
    const dz = target.z + target.vz * 0.35 - this.ball.z;
    const dist = Math.hypot(dx, dz);
    const speed = clamp(10.5 + dist * 0.36, 10.5, 19);
    const err = (1 - ai.passAccuracy) * 0.14;
    const ang = Math.atan2(dx, dz) + (Math.random() - 0.5) * err;

    this.ball.vx = Math.sin(ang) * speed;
    this.ball.vz = Math.cos(ang) * speed;
    this.ball.vy = passToHuman ? 0.9 : 0.4;
    this.ball.spin = 0;
    this.ball.freeTimer = 0.22;
    this.carrierId = null;
    this.lastTouchedBy = actor.id;
    if (actor.isHome) this.lastTeammatePasserId = actor.id;
    actor.kickCooldown = 0.45;
    this.audio.playKick(0.45);
  }

  private performAIShot(actor: ActorEntity, ai: AIStats, goalZ: number): void {
    const corner = Math.random() < 0.5 ? -1 : 1;
    const errX = (1 - ai.shotAccuracy) * 3.8;
    const targetX = corner * (GOAL_HALF_W - 0.7) + (Math.random() - 0.5) * errX;
    const dx = targetX - this.ball.x;
    const dz = goalZ - this.ball.z;
    const dist = Math.hypot(dx, dz);
    const speed = ai.shotPower * 0.92;
    this.ball.vx = (dx / dist) * speed;
    this.ball.vz = (dz / dist) * speed;
    this.ball.vy = 1.8 + Math.random() * 2.8;
    this.ball.spin = (Math.random() - 0.5) * 1.6;
    this.ball.freeTimer = 0.25;
    this.carrierId = null;
    this.lastTouchedBy = actor.id;
    actor.kickCooldown = 0.65;
    this.audio.playKick(0.75);
  }

  private updateBallPhysics(dt: number, celebrating: boolean): void {
    if (this.ball.freeTimer > 0) this.ball.freeTimer -= dt;

    // When held by a carrier, dribble ball tightly ahead of their feet
    const carrier = this.actors.find((a) => a.id === this.carrierId);
    if (carrier && !celebrating) {
      const dribbleDist = carrier.isHuman ? 0.88 : 0.72;
      const sideBob = carrier.isHuman ? Math.sin(carrier.stepPhase) * 0.08 : 0;
      const fx = Math.sin(carrier.yaw);
      const fz = Math.cos(carrier.yaw);
      const tx = carrier.x + fx * dribbleDist - fz * sideBob;
      const tz = carrier.z + fz * dribbleDist + fx * sideBob;
      const k = 1 - Math.exp(-16 * dt);
      this.ball.x = lerp(this.ball.x, tx, k);
      this.ball.z = lerp(this.ball.z, tz, k);
      this.ball.y = lerp(this.ball.y, BALL_RADIUS, k);
      this.ball.vx = carrier.vx;
      this.ball.vz = carrier.vz;
      this.ball.vy = 0;
      this.ball.spin = 0;
      this.syncBallMesh(dt);
      return;
    }

    // Magnus curve force in flight
    const magnus = computeMagnusAcceleration(this.ball.vx, this.ball.vz, this.ball.spin);
    this.ball.vx += magnus.ax * dt;
    this.ball.vz += magnus.az * dt;
    this.ball.spin *= 1 - dt * 0.75;

    // Gravity
    this.ball.vy -= 14.5 * dt;

    this.ball.x += this.ball.vx * dt;
    this.ball.y += this.ball.vy * dt;
    this.ball.z += this.ball.vz * dt;

    // Ground bounce & turf rolling friction
    if (this.ball.y <= BALL_RADIUS) {
      this.ball.y = BALL_RADIUS;
      if (this.ball.vy < -1.8) {
        this.ball.vy = -this.ball.vy * 0.56;
      } else {
        this.ball.vy = 0;
      }
      const drag = 1 - Math.min(1, dt * 1.45);
      this.ball.vx *= drag;
      this.ball.vz *= drag;
    } else {
      // Lighter air drag
      const airDrag = 1 - Math.min(1, dt * 0.28);
      this.ball.vx *= airDrag;
      this.ball.vz *= airDrag;
    }

    // Goalposts & crossbar reflection check
    for (const gz of [-PITCH_HALF_L, PITCH_HALF_L]) {
      for (const px of [-GOAL_HALF_W, GOAL_HALF_W]) {
        const dPost = Math.hypot(this.ball.x - px, this.ball.z - gz);
        if (dPost < BALL_RADIUS + 0.14 && this.ball.y < GOAL_HEIGHT + 0.15) {
          const nx = (this.ball.x - px) / Math.max(0.01, dPost);
          const nz = (this.ball.z - gz) / Math.max(0.01, dPost);
          const dot = this.ball.vx * nx + this.ball.vz * nz;
          if (dot < 0) {
            this.ball.vx = (this.ball.vx - 2 * dot * nx) * 0.68;
            this.ball.vz = (this.ball.vz - 2 * dot * nz) * 0.68;
            this.ball.x = px + nx * (BALL_RADIUS + 0.16);
            this.ball.z = gz + nz * (BALL_RADIUS + 0.16);
            this.audio.playPostClank();
            this.camShake = Math.max(this.camShake, 0.2);
          }
        }
      }
      // Crossbar
      if (Math.abs(this.ball.x) < GOAL_HALF_W && Math.abs(this.ball.z - gz) < BALL_RADIUS + 0.12 && Math.abs(this.ball.y - GOAL_HEIGHT) < BALL_RADIUS + 0.12) {
        this.ball.vz = -this.ball.vz * 0.65;
        this.ball.vy = -this.ball.vy * 0.55;
        this.audio.playPostClank();
      }
    }

    // Check Goal!
    if (!celebrating) {
      const scored = checkGoalScored(this.ball.x, this.ball.y, this.ball.z);
      if (scored) {
        this.handleGoalScored(scored);
      }
    }

    // Smooth boundary boards keep ball fast & playable
    const inGoalMouthX = Math.abs(this.ball.x) < GOAL_HALF_W - BALL_RADIUS * 0.2;
    if (this.ball.x > PITCH_HALF_W + 2.5 || this.ball.x < -PITCH_HALF_W - 2.5) {
      this.ball.vx = -this.ball.vx * 0.55;
      this.ball.x = clamp(this.ball.x, -PITCH_HALF_W + 0.4, PITCH_HALF_W - 0.4);
    }
    if (!inGoalMouthX && (this.ball.z > PITCH_HALF_L + 2.0 || this.ball.z < -PITCH_HALF_L - 2.0)) {
      this.ball.vz = -this.ball.vz * 0.55;
      this.ball.z = clamp(this.ball.z, -PITCH_HALF_L + 0.4, PITCH_HALF_L - 0.4);
    }
    // Back of goal net containment
    if (this.ball.z > PITCH_HALF_L + GOAL_DEPTH - BALL_RADIUS) {
      this.ball.z = PITCH_HALF_L + GOAL_DEPTH - BALL_RADIUS;
      this.ball.vz = -Math.abs(this.ball.vz) * 0.2;
      this.ball.vx *= 0.4;
    } else if (this.ball.z < -PITCH_HALF_L - GOAL_DEPTH + BALL_RADIUS) {
      this.ball.z = -PITCH_HALF_L - GOAL_DEPTH + BALL_RADIUS;
      this.ball.vz = Math.abs(this.ball.vz) * 0.2;
      this.ball.vx *= 0.4;
    }

    this.syncBallMesh(dt);
  }

  private handleGoalScored(scoringTeam: 'home' | 'away'): void {
    if (scoringTeam === 'home') {
      this.homeScore++;
      if (this.lastTouchedBy === this.humanActor.id) {
        this.stats.goals++;
        this.showBanner('VÀO!!! BÀN THẮNG CỦA BẠN!', 'goal', 2.4);
      } else {
        if (this.lastTeammatePasserId === this.humanActor.id) {
          this.stats.assists++;
          this.showBanner('VÀO!!! BẠN ĐÃ KIẾN TẠO!', 'goal', 2.4);
        } else {
          this.showBanner('VÀO!!! ĐỒNG ĐỘI GHI BÀN!', 'goal', 2.4);
        }
      }
      if (this.awayGoal) {
        this.awayGoal.rippleTime = 0;
        this.awayGoal.rippleX = clamp(this.ball.x, -GOAL_HALF_W + 0.5, GOAL_HALF_W - 0.5);
        this.awayGoal.rippleY = clamp(this.ball.y - GOAL_HEIGHT / 2, -GOAL_HEIGHT * 0.4, GOAL_HEIGHT * 0.4);
        this.awayGoal.rippleStrength = 0.72;
      }
      this.spawnParticles(this.ball.x, 1.8, PITCH_HALF_L - 0.5, 28, '#facc15', 7.5);
      this.spawnParticles(this.ball.x, 2.2, PITCH_HALF_L - 0.5, 16, this.homeTeam.primaryColor, 6.5);
    } else {
      this.awayScore++;
      this.showBanner('ĐỐI THỦ ĐÃ GHI BÀN!', 'danger', 2.4);
      if (this.homeGoal) {
        this.homeGoal.rippleTime = 0;
        this.homeGoal.rippleX = clamp(this.ball.x, -GOAL_HALF_W + 0.5, GOAL_HALF_W - 0.5);
        this.homeGoal.rippleY = clamp(this.ball.y - GOAL_HEIGHT / 2, -GOAL_HEIGHT * 0.4, GOAL_HEIGHT * 0.4);
        this.homeGoal.rippleStrength = 0.72;
      }
      this.spawnParticles(this.ball.x, 1.8, -PITCH_HALF_L + 0.5, 24, '#ef4444', 6.5);
    }

    this.scoreFlash = scoringTeam;
    this.scoreFlashTimer = 2.6;
    this.goalCelebrationTimer = 2.4;
    this.carrierId = null;
    this.camShake = 0.35;
    this.audio.playGoalRoar();
    this.audio.playWhistle('goal');
    this.emitHud();
  }

  private updatePossessionPickup(): void {
    if (this.carrierId !== null || this.ball.freeTimer > 0) return;

    let best: ActorEntity | null = null;
    let bestDist = Infinity;
    for (const a of this.actors) {
      if (a.kickCooldown > 0) continue;
      const reach = a.slot.role === 'GK' ? (a.isHome ? this.homeAI.gkReach : this.awayAI.gkReach) : 1.08;
      const maxH = a.slot.role === 'GK' ? GOAL_HEIGHT * 0.96 : 1.55;
      if (this.ball.y > maxH) continue;
      const d = this.distanceToBall(a);
      if (d < reach && d < bestDist) {
        bestDist = d;
        best = a;
      }
    }

    if (best) {
      // Check GK save sound on fast shots
      const ballSpeed = Math.hypot(this.ball.vx, this.ball.vz);
      if (best.slot.role === 'GK' && ballSpeed > 11.5) {
        this.audio.playSave();
        this.showBanner(best.isHome ? 'THỦ MÔN CỨU THUA!' : 'THỦ MÔN BẠN BỊ CẢN PHÁ!', 'save', 1.25);
        this.spawnParticles(this.ball.x, this.ball.y, this.ball.z, 8, '#ffffff', 4.0);
      }

      if (best.isHome && this.lastTeammatePasserId === this.humanActor.id && !best.isHuman) {
        this.stats.passesCompleted++;
      }

      this.carrierId = best.id;
      this.lastTouchedBy = best.id;
      if (!best.isHome) {
        this.lastTeammatePasserId = null;
      }
      best.decisionTimer = best.isHome ? this.homeAI.decisionInterval * 0.75 : this.awayAI.decisionInterval * 0.75;
    }
  }

  private syncBallMesh(dt: number): void {
    this.ballMesh.position.set(this.ball.x, this.ball.y, this.ball.z);
    const sp = Math.hypot(this.ball.vx, this.ball.vz);
    if (sp > 0.1) {
      this.ballMesh.rotation.x += (this.ball.vz / BALL_RADIUS) * dt * 0.7;
      this.ballMesh.rotation.z -= (this.ball.vx / BALL_RADIUS) * dt * 0.7;
    }
    const hScale = clamp(1 - (this.ball.y - BALL_RADIUS) * 0.14, 0.4, 1);
    this.ballShadow.position.set(this.ball.x, 0.02, this.ball.z);
    this.ballShadow.scale.set(hScale, hScale, 1);
  }

  private resolveActorSeparations(): void {
    const minSep = 0.92;
    for (let i = 0; i < this.actors.length; i++) {
      for (let j = i + 1; j < this.actors.length; j++) {
        const a = this.actors[i];
        const b = this.actors[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < minSep) {
          const push = (minSep - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          a.x = clamp(a.x - nx * push, -PITCH_HALF_W + 0.65, PITCH_HALF_W - 0.65);
          a.z = clamp(a.z - nz * push, -PITCH_HALF_L + 0.65, PITCH_HALF_L - 0.65);
          b.x = clamp(b.x + nx * push, -PITCH_HALF_W + 0.65, PITCH_HALF_W - 0.65);
          b.z = clamp(b.z + nz * push, -PITCH_HALF_L + 0.65, PITCH_HALF_L - 0.65);
        }
      }
    }
  }

  private updateActorVisuals(dt: number, idleOnly: boolean): void {
    for (const a of this.actors) {
      if (!a.rig) continue;
      // Hide AI player rig if clipping right inside first-person camera eye
      const distToHuman = this.distanceBetween(a, this.humanActor);
      a.rig.group.visible = this.screen === 'title' || distToHuman > 0.95;

      a.rig.group.position.set(a.x, 0, a.z);
      a.rig.group.rotation.y = a.yaw;

      // Highlight ball carrier or GK dive lean
      a.rig.ring.visible = this.carrierId === a.id;
      if (this.carrierId === a.id) {
        (a.rig.ring.material as THREE.MeshBasicMaterial).color.set(a.isHome ? '#38bdf8' : '#ef4444');
      }

      if (a.diveTimer > 0) {
        a.rig.body.rotation.z = -a.diveDirX * 0.95;
        a.rig.body.position.y = -0.35;
      } else {
        a.rig.body.rotation.z = lerp(a.rig.body.rotation.z, 0, Math.min(1, dt * 10));
        a.rig.body.position.y = lerp(a.rig.body.position.y, 0, Math.min(1, dt * 10));
      }

      const speed = idleOnly ? 0 : Math.hypot(a.vx, a.vz);
      const swing = speed > 0.3 ? Math.sin(a.stepPhase) * clamp(speed / 7.5, 0.2, 0.95) : 0;
      a.rig.leftLeg.rotation.x = swing * 0.72;
      a.rig.rightLeg.rotation.x = -swing * 0.72;
      a.rig.leftArm.rotation.x = -swing * 0.55;
      a.rig.rightArm.rotation.x = swing * 0.55;
    }
  }

  private updateFirstPersonCamera(dt: number, running: boolean): void {
    const p = this.humanActor;
    const speed = Math.hypot(p.vx, p.vz);
    const sprinting = running && speed > this.homeAI.speed * 1.02;

    // Head bob synced to stride phase + decaying trauma shake
    const bobAmp = sprinting ? 0.068 : speed > 0.4 ? 0.036 : 0.008;
    const bobY = Math.sin(p.stepPhase * 2) * bobAmp;
    const shakeAmt = this.camShake * this.camShake;
    const sx = (Math.random() - 0.5) * shakeAmt * 0.45;
    const sy = (Math.random() - 0.5) * shakeAmt * 0.45;
    this.camShake = Math.max(0, this.camShake - dt * 1.8);

    // Subtle tackle lunge dip
    const tackleDip = p.tackleTimer > 0 ? Math.sin((p.tackleTimer / 0.5) * Math.PI) * 0.48 : 0;

    this.camera.position.set(p.x + sx, 1.66 + bobY + sy - tackleDip, p.z);
    // Negative camPitch looks DOWN toward the grass, ball, and player cleats
    _euler.set(this.camPitch, this.camYaw + Math.PI, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(_euler);

    // Sprint FOV kick
    const targetFov = sprinting ? 75 : 68;
    this.currentFov = lerp(this.currentFov, targetFov, 1 - Math.exp(-8 * dt));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Update visible first-person cleats anchored at player feet aligned with yaw
    this.fpBoots.group.position.set(p.x, 0, p.z);
    this.fpBoots.group.rotation.y = this.camYaw + Math.PI;
    const stride = speed > 0.3 ? Math.sin(p.stepPhase) * 0.16 : 0;
    this.fpBoots.leftFoot.position.z = -0.62 + stride;
    this.fpBoots.rightFoot.position.z = -0.62 - stride;
    this.fpBoots.leftFoot.position.y = 0.12 + Math.max(0, -stride * 0.25);
    this.fpBoots.rightFoot.position.y = 0.12 + Math.max(0, stride * 0.25);

    if (this.kickAnimTimer > 0) {
      const kickSwing = Math.sin((this.kickAnimTimer / 0.28) * Math.PI) * 0.45;
      if (this.kickFootSide > 0) {
        this.fpBoots.rightFoot.position.z = -0.62 - kickSwing;
        this.fpBoots.rightFoot.position.y = 0.14 + kickSwing * 0.4;
      } else {
        this.fpBoots.leftFoot.position.z = -0.62 - kickSwing;
        this.fpBoots.leftFoot.position.y = 0.14 + kickSwing * 0.4;
      }
    }
  }

  private spawnParticles(x: number, y: number, z: number, count: number, hex: string, speed: number): void {
    const col = new THREE.Color(hex);
    for (let i = 0; i < count; i++) {
      const pt = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      pt.active = true;
      pt.life = 0;
      pt.maxLife = 0.45 + Math.random() * 0.65;
      pt.x = x;
      pt.y = y;
      pt.z = z;
      const a = Math.random() * Math.PI * 2;
      const sp = (0.35 + Math.random() * 0.65) * speed;
      pt.vx = Math.cos(a) * sp;
      pt.vz = Math.sin(a) * sp;
      pt.vy = 2.2 + Math.random() * speed * 0.75;
      pt.scale = 0.7 + Math.random() * 0.8;
      pt.color.copy(col);
    }
  }

  private updateParticles(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const pt = this.particles[i];
      if (!pt.active) continue;
      anyChanged = true;
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        pt.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      pt.vy -= 11.5 * dt;
      pt.x += pt.vx * dt;
      pt.y = Math.max(0.04, pt.y + pt.vy * dt);
      pt.z += pt.vz * dt;
      const s = pt.scale * (1 - pt.life / pt.maxLife);
      _vec3.set(pt.x, pt.y, pt.z);
      _euler.set(pt.life * 6, pt.life * 4, 0);
      _quat.setFromEuler(_euler);
      _scale3.set(s, s, s);
      _mat4.compose(_vec3, _quat, _scale3);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, pt.color);
    }
    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  // ---- Mini-map Radar Direct 2D Canvas Rendering ----
  private drawMinimap(): void {
    const ctx = this.minimapCtx;
    const canvas = this.minimapCanvas;
    if (!ctx || !canvas || this.screen !== 'playing') return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Dark emerald radar background
    ctx.fillStyle = 'rgba(10, 38, 24, 0.88)';
    ctx.fillRect(0, 0, w, h);

    // Pitch lines
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.beginPath();
    ctx.moveTo(3, h / 2);
    ctx.lineTo(w - 3, h / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 11, 0, Math.PI * 2);
    ctx.stroke();

    // Goal notches (attacking top = +Z)
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillRect(w / 2 - 11, 1, 22, 3);
    ctx.fillRect(w / 2 - 11, h - 4, 22, 3);

    // Coordinate transform: +Z maps toward TOP of radar so forward = up!
    const toRX = (x: number) => w / 2 - (x / PITCH_WIDTH) * (w - 8);
    const toRY = (z: number) => h / 2 - (z / PITCH_LENGTH) * (h - 8);

    // Player FOV Vision Cone (dy = -cosYaw, dx = -sinYaw)
    const px = toRX(this.humanActor.x);
    const py = toRY(this.humanActor.z);
    const viewAngle = Math.atan2(-Math.cos(this.camYaw), -Math.sin(this.camYaw));
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, 28, viewAngle - 0.56, viewAngle + 0.56);
    ctx.closePath();
    ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
    ctx.fill();

    // Teammates & Opponents
    for (const a of this.actors) {
      if (a.isHuman) continue;
      const ax = toRX(a.x);
      const ay = toRY(a.z);
      ctx.beginPath();
      ctx.arc(ax, ay, a.slot.role === 'GK' ? 3.5 : 3.0, 0, Math.PI * 2);
      ctx.fillStyle = a.isHome ? this.homeTeam.primaryColor : this.awayTeam.primaryColor;
      ctx.fill();
      ctx.strokeStyle = a.isHome ? '#0f172a' : '#f8fafc';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // Human player marker (bright amber triangle/dot)
    ctx.beginPath();
    ctx.arc(px, py, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.strokeStyle = '#070d16';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Soccer ball
    const bx = toRX(this.ball.x);
    const by = toRY(this.ball.z);
    ctx.beginPath();
    ctx.arc(bx, by, 3.0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#070d16';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // ---- Helpers ----
  private distanceToBall(a: ActorEntity): number {
    return Math.hypot(a.x - this.ball.x, a.z - this.ball.z);
  }

  private distanceBetween(a: ActorEntity, b: ActorEntity): number {
    return Math.hypot(a.x - b.x, a.z - b.z);
  }

  private findNearestOpponent(actor: ActorEntity): ActorEntity | null {
    let best: ActorEntity | null = null;
    let bestDist = Infinity;
    for (const o of this.actors) {
      if (o.isHome === actor.isHome) continue;
      const d = this.distanceBetween(actor, o);
      if (d < bestDist) {
        bestDist = d;
        best = o;
      }
    }
    return best;
  }

  private getPossessionState(): PossessionState {
    if (!this.carrierId) return 'loose';
    if (this.carrierId === this.humanActor.id) return 'player';
    const c = this.actors.find((a) => a.id === this.carrierId);
    if (!c) return 'loose';
    return c.isHome ? 'teammate' : 'opponent';
  }

  private showBanner(text: string, kind: 'goal' | 'info' | 'save' | 'danger', dur: number): void {
    this.bannerText = text;
    this.bannerKind = kind;
    this.bannerTimer = dur;
  }

  private emitHud(): void {
    const isMoving = Math.hypot(this.humanActor.vx, this.humanActor.vz) > 0.5;
    const isSprinting =
      isMoving && (this.touchSprint || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && this.humanActor.stamina > 4;

    this.callbacks.onHudUpdate({
      homeScore: this.homeScore,
      awayScore: this.awayScore,
      matchSeconds: this.matchSeconds,
      possession: this.getPossessionState(),
      stamina: Math.round(this.humanActor.stamina),
      shotCharge: this.shotCharge,
      callForPassActive: this.callForPassTimer > 0,
      teamPressActive: this.teamPressTimer > 0,
      bannerText: this.bannerText,
      bannerKind: this.bannerKind,
      isSprinting,
      scoreFlash: this.scoreFlash,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleBlur);
    this.resizeObserver?.disconnect();
    for (const d of this.stadiumDisposables) d.dispose();
    this.shadowTex?.dispose();
    this.ballTex?.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    this.renderBound = false;
    void this.renderBound;
  }
}
