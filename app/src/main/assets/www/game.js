/* ============================================================
   PINBALL 3D — three.js (rendu) + cannon.js (physique)
   Table inclinée, flippers tactiles, bumpers, lanceur, scores.
   Thèmes : textures 2D fournies par l'utilisateur.
   Décor : modèle GLB "Citadelle Arcanique" chargé en fond.
   ============================================================ */

'use strict';

// ----- Constantes de la table (unités monde) -----
var TABLE_W = 6;          // largeur
var TABLE_L = 11;         // longueur
var TILT = 6.5 * Math.PI / 180;   // inclinaison de la table
var BALL_R = 0.19;
var GRAVITY = 9.82;

var THEMES = [
  { nom: 'Cosmos', fichier: 'assets/themes/cosmos.png', couleur: 0x3a2a7a }
];
var themeIndex = 0;

// ----- Etat du jeu -----
var score = 0, billes = 3, enJeu = false, pretALancer = true;
var chargeLanceur = 0, lanceurAppuye = false;

// ----- three.js -----
var renderer, scene, camera, tableGroup, ballMesh, tableMat, backMat;
var flipGMesh, flipDMesh, bumperMeshes = [], lumieres = [];

// ----- cannon.js -----
var world, ballBody, flipG, flipD, hingeG, hingeD;
var flipGCible = 0, flipDCible = 0;   // angle visé (0 = repos, 1 = activé)

var horloge, glbCharge = false;
var chargeurTex = new THREE.TextureLoader();
function matSprite(fichier, opts) {
  var params = { transparent: true, alphaTest: 0.05, side: THREE.DoubleSide };
  if (opts) for (var k in opts) params[k] = opts[k];
  var m = new THREE.MeshBasicMaterial(params);
  chargeurTex.load(fichier, function (t) {
    t.anisotropy = 8; t.encoding = THREE.sRGBEncoding;
    m.map = t; m.needsUpdate = true;
  });
  return m;
}
var plungerMesh, plungerBaseY, etoileMesh, haloMesh, trouPos = { x: -1.9, z: -4.2 };
var enLancement = false;
var LANE_X = TABLE_W / 2 - 0.31;   // centre du couloir de lancement

function cadrerCamera() {
  // Recule la caméra en fonction du format de l'écran pour voir toute la table
  var aspect = window.innerWidth / window.innerHeight;
  var recul = aspect < 0.55 ? 13.5 : (aspect < 0.75 ? 12 : 10.5);
  camera.position.set(0, recul * 0.95, recul * 0.62);
  camera.lookAt(0, 0, 0.4);
}

init();

function init() {
  var canvas = document.getElementById('c');
  renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  canvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    setTimeout(function () { location.reload(); }, 400);
  }, false);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05060f);
  scene.fog = new THREE.Fog(0x05060f, 18, 40);

  camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
  cadrerCamera();

  // Lumières
  var amb = new THREE.AmbientLight(0x555577, 1.5);
  scene.add(amb);
  var dir = new THREE.DirectionalLight(0xfff2d0, 1.4);
  dir.position.set(3, 12, 6);
  dir.castShadow = true;
  dir.shadow.mapSize.set(1024, 1024);
  dir.shadow.camera.left = -8; dir.shadow.camera.right = 8;
  dir.shadow.camera.top = 8; dir.shadow.camera.bottom = -8;
  scene.add(dir);
  var spot = new THREE.PointLight(0x88bbff, 1.0, 25);
  spot.position.set(0, 6, -4);
  scene.add(spot);

  // Groupe table incliné
  tableGroup = new THREE.Group();
  tableGroup.rotation.x = -TILT;
  scene.add(tableGroup);

  construireTableVisuelle();
  construireDecor();
  construirePhysique();
  chargerTheme(0);
  chargerCitadelle();

  horloge = new THREE.Clock();

  // Entrées tactiles + clavier (pour test navigateur)
  ecouterEntrees();
  var btn = document.getElementById('themeBtn');
  if (THEMES.length < 2) btn.style.display = 'none';
  var dernierTheme = 0;
  function themeSuivant() {
    var maintenant = Date.now();
    if (maintenant - dernierTheme < 350) return;   // anti double déclenchement touch+click
    dernierTheme = maintenant;
    themeIndex = (themeIndex + 1) % THEMES.length;
    chargerTheme(themeIndex);
  }
  btn.addEventListener('touchstart', function (e) { e.stopPropagation(); }, { passive: true });
  btn.addEventListener('touchend', function (e) {
    e.stopPropagation(); e.preventDefault(); themeSuivant();
  }, { passive: false });
  btn.addEventListener('click', themeSuivant);
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    cadrerCamera();
  });

  document.getElementById('loading').style.display = 'none';
  message('Touchez en bas a droite pour lancer', 2600);
  animer();
}

// ============================================================
//  VISUEL
// ============================================================
function construireTableVisuelle() {
  // Plateau texturé
  tableMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.15 });
  var plateau = new THREE.Mesh(new THREE.PlaneGeometry(TABLE_W, TABLE_L), tableMat);
  plateau.rotation.x = -Math.PI / 2;
  plateau.receiveShadow = true;
  tableGroup.add(plateau);

  // Bords en bois
  var bois = new THREE.MeshStandardMaterial({ color: 0x181225, roughness: 0.45, metalness: 0.6 });
  var h = 0.5, ep = 0.25;
  [[-TABLE_W / 2 - ep / 2, 0, TABLE_L], [TABLE_W / 2 + ep / 2, 0, TABLE_L]].forEach(function (p) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(ep, h, TABLE_L + ep * 2), bois);
    m.position.set(p[0], h / 2, 0);
    m.castShadow = true;
    tableGroup.add(m);
  });
  var haut = new THREE.Mesh(new THREE.BoxGeometry(TABLE_W + ep * 2, h, ep), bois);
  haut.position.set(0, h / 2, -TABLE_L / 2 - ep / 2);
  haut.castShadow = true;
  tableGroup.add(haut);

  // Bille argentee lumineuse, avec sa propre lumiere et un halo au sol
  var chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0.85,
                                                emissive: 0x99aaff, emissiveIntensity: 0.4 });
  ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 24), chrome);
  ballMesh.castShadow = true;
  tableGroup.add(ballMesh);
  var lumBille = new THREE.PointLight(0xaabbff, 0.9, 3.5);
  ballMesh.add(lumBille);
  // Halo : degrade radial genere en memoire (aucun fichier necessaire)
  var cnv = document.createElement('canvas');
  cnv.width = cnv.height = 128;
  var ctx = cnv.getContext('2d');
  var grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
  grad.addColorStop(0, 'rgba(170,190,255,0.85)');
  grad.addColorStop(1, 'rgba(170,190,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  var texHalo = new THREE.CanvasTexture(cnv);
  haloMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9),
    new THREE.MeshBasicMaterial({ map: texHalo, transparent: true, depthWrite: false,
                                  blending: THREE.AdditiveBlending }));
  haloMesh.rotation.x = -Math.PI / 2;
  tableGroup.add(haloMesh);

  // Flippers : sprites gauche et droit distincts, poses a plat sur la table
  var flipGeo = new THREE.PlaneGeometry(1.35, 0.5);
  flipGMesh = new THREE.Mesh(flipGeo, matSprite('assets/sprites/flipper_g.png'));
  flipDMesh = new THREE.Mesh(flipGeo, matSprite('assets/sprites/flipper_d.png'));
  flipGMesh.rotation.order = 'YXZ'; flipDMesh.rotation.order = 'YXZ';
  tableGroup.add(flipGMesh); tableGroup.add(flipDMesh);

  // Bumpers : socle sombre + illustration ronde de la planche
  var positionsBumpers = [[-1.2, -2.6], [1.2, -2.6], [0, -3.6]];
  var matBumperSprite = matSprite('assets/sprites/bumper.png');
  positionsBumpers.forEach(function (p) {
    var g = new THREE.Group();
    var base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.47, 0.16, 24),
      new THREE.MeshStandardMaterial({ color: 0x1a1a26, roughness: 0.5, metalness: 0.7 }));
    base.position.y = 0.08;
    var haut = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.9), matBumperSprite);
    haut.rotation.x = -Math.PI / 2;
    haut.position.y = 0.175;
    g.add(base); g.add(haut);
    g.position.set(p[0], 0, p[1]);
    g.userData.dome = haut;
    tableGroup.add(g);
    bumperMeshes.push(g);
  });

  // Couloir du lanceur (mur intérieur droit)
  var murLanceur = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 8.6), bois);
  murLanceur.position.set(TABLE_W / 2 - 0.72, 0.17, TABLE_L / 2 - 4.3 - 0.6);
  tableGroup.add(murLanceur);

  // Slingshots : triangles illustres poses a plat au-dessus des flippers
  var slingG = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.35), matSprite('assets/sprites/slingshot_g.png'));
  slingG.rotation.order = 'YXZ'; slingG.rotation.y = -0.5; slingG.rotation.x = -Math.PI / 2;
  slingG.position.set(-1.85, 0.03, 3.05);
  tableGroup.add(slingG);
  var slingD = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.35), matSprite('assets/sprites/slingshot_d.png'));
  slingD.rotation.order = 'YXZ'; slingD.rotation.y = 0.5; slingD.rotation.x = -Math.PI / 2;
  slingD.position.set(1.85, 0.03, 3.05);
  tableGroup.add(slingD);
  // Déflecteur en haut du couloir de lancement
  var defl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.4, 1.4), bois);
  defl.position.set(TABLE_W / 2 - 0.35, 0.2, -TABLE_L / 2 + 0.7);
  defl.rotation.y = Math.PI / 4;
  tableGroup.add(defl);

  // Lampes rollover illustrees le long des bords (texture partagee, materiaux individuels
  // pour pouvoir animer l'opacite de chacune)
  var matsLampes = [];
  for (var i = 0; i < 6; i++) {
    var ml = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.05, side: THREE.DoubleSide });
    matsLampes.push(ml);
    var lampe = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), ml);
    lampe.rotation.x = -Math.PI / 2;
    var cote = (i % 2 === 0) ? -1 : 1;
    lampe.position.set(cote * (TABLE_W / 2 - 0.55), 0.02, -TABLE_L / 2 + 1.4 + i * 1.4);
    tableGroup.add(lampe);
    lumieres.push(lampe);
  }
  chargeurTex.load('assets/sprites/lampe.png', function (t) {
    t.anisotropy = 8; t.encoding = THREE.sRGBEncoding;
    matsLampes.forEach(function (m) { m.map = t; m.needsUpdate = true; });
  });

  // Lanceur a ressort illustre, dresse dans le couloir
  plungerMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 2.2), matSprite('assets/sprites/plunger.png'));
  plungerBaseY = 1.0;
  plungerMesh.position.set(TABLE_W / 2 - 0.31, plungerBaseY, TABLE_L / 2 - 0.15);
  tableGroup.add(plungerMesh);

  // Grand soleil mecanique tournant au centre du plateau
  etoileMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.3), matSprite('assets/sprites/soleil.png'));
  etoileMesh.rotation.order = 'YXZ';
  etoileMesh.rotation.x = -Math.PI / 2;
  etoileMesh.position.set(0, 0.035, -1.3);
  tableGroup.add(etoileMesh);

  // Trou bonus en haut a gauche
  var trou = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.65), matSprite('assets/sprites/trou.png'));
  trou.rotation.x = -Math.PI / 2;
  trou.position.set(trouPos.x, 0.025, trouPos.z);
  tableGroup.add(trou);

  // Tablier aile decoratif sous les flippers
  var tablier = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.25), matSprite('assets/sprites/tablier.png'));
  tablier.rotation.x = -Math.PI / 2;
  tablier.position.set(0, 0.028, 4.75);
  tableGroup.add(tablier);

  // Rampe en U dressee devant le mur du fond
  var rampe = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.2), matSprite('assets/sprites/rampe_u.png'));
  rampe.position.set(-0.4, 1.05, -4.95);
  tableGroup.add(rampe);

  // Trois cibles triangles au-dessus des bumpers (materiau partage, pas d'animation individuelle)
  var matCible = matSprite('assets/sprites/cible.png');
  [[-2.0, -4.4], [0, -4.75], [2.0, -4.4]].forEach(function (p) {
    var c = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.4), matCible);
    c.rotation.x = -Math.PI / 2;
    c.position.set(p[0], 0.025, p[1]);
    tableGroup.add(c);
  });
}

function construireDecor() {
  // Fronton vertical derriere la table, comme le backglass d'un vrai flipper
  backMat = new THREE.MeshBasicMaterial({ color: 0x223344 });
  var fronton = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 4.6), backMat);
  fronton.position.set(0, 2.6, -TABLE_L / 2 - 0.45);
  scene.add(fronton);
  var cadre = new THREE.Mesh(new THREE.BoxGeometry(7.0, 5.0, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x33241a, roughness: 0.7 }));
  cadre.position.set(0, 2.6, -TABLE_L / 2 - 0.58);
  scene.add(cadre);

  // Ciel etoile
  var n = 400, pos = new Float32Array(n * 3);
  for (var i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 60;
    pos[i * 3 + 1] = Math.random() * 30 - 2;
    pos[i * 3 + 2] = -8 - Math.random() * 30;
  }
  var geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  var etoiles = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xaaccff, size: 0.09, sizeAttenuation: true }));
  scene.add(etoiles);
}

function chargerTheme(idx) {
  var t = THEMES[idx];
  // Teinte du thème en attendant la texture (et si elle échoue)
  tableMat.color.setHex(t.couleur);
  new THREE.TextureLoader().load(t.fichier, function (tex) {
    tex.anisotropy = 8;
    tex.encoding = THREE.sRGBEncoding;
    tableMat.map = tex;
    tableMat.color.setHex(0xffffff);
    tableMat.needsUpdate = true;
    if (backMat) {
      backMat.map = tex;
      backMat.color.setHex(0xffffff);
      backMat.needsUpdate = true;
    }
  }, undefined, function () {
    message('Texture introuvable : ' + t.nom, 1800);
  });
  // (les bumpers gardent leurs couleurs d'illustration, plus de teinte a appliquer)
  document.getElementById('themeBtn').textContent = 'Theme : ' + t.nom + ' \u25B6';
}

function chargerCitadelle() {
  // Le GLB original (49 Mo) sature la memoire GPU du WebView et fait planter
  // le rendu. On ne charge qu'une eventuelle version legere (< 10 Mo).
  if (!THREE.GLTFLoader) return;
  var loader = new THREE.GLTFLoader();
  loader.load('assets/model/citadelle_light.glb', function (gltf) {
    var modele = gltf.scene;
    // Normaliser la taille et le placer derrière la table en décor
    var boite = new THREE.Box3().setFromObject(modele);
    var taille = boite.getSize(new THREE.Vector3());
    var echelle = 7 / Math.max(taille.x, taille.y, taille.z);
    modele.scale.setScalar(echelle);
    boite.setFromObject(modele);
    var centre = boite.getCenter(new THREE.Vector3());
    modele.position.sub(centre);
    modele.position.set(0, 1.5, -TABLE_L / 2 - 4);
    scene.add(modele);
    glbCharge = true;
  }, function (xhr) {
    if (xhr.total) {
      var pct = Math.round(xhr.loaded / xhr.total * 100);
      var el = document.getElementById('loadpct');
      if (el && pct < 100) el.textContent = 'Decor 3D : ' + pct + '%';
    }
  }, function () { /* décor optionnel : on ignore l'erreur */ });
}

// ============================================================
//  PHYSIQUE
// ============================================================
function construirePhysique() {
  world = new CANNON.World();
  // La gravité "descend" la pente : composante -Z (vers les flippers) + -Y
  world.gravity.set(0, -GRAVITY * Math.cos(TILT), GRAVITY * Math.sin(TILT));
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.solver.iterations = 20;

  var matBille = new CANNON.Material('bille');
  var matTable = new CANNON.Material('table');
  var matBumper = new CANNON.Material('bumper');
  world.addContactMaterial(new CANNON.ContactMaterial(matBille, matTable,
    { friction: 0.02, restitution: 0.3 }));
  world.addContactMaterial(new CANNON.ContactMaterial(matBille, matBumper,
    { friction: 0.0, restitution: 1.3 }));

  // Sol
  var sol = new CANNON.Body({ mass: 0, material: matTable });
  sol.addShape(new CANNON.Plane());
  sol.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
  world.addBody(sol);

  // Murs extérieurs + haut
  ajouterBoite(0, 0.25, -TABLE_L / 2 - 0.125, TABLE_W + 0.5, 0.5, 0.25, matTable);       // haut
  ajouterBoite(-TABLE_W / 2 - 0.125, 0.25, 0, 0.25, 0.5, TABLE_L + 0.5, matTable);        // gauche
  ajouterBoite(TABLE_W / 2 + 0.125, 0.25, 0, 0.25, 0.5, TABLE_L + 0.5, matTable);         // droite
  // Mur intérieur du couloir de lancement
  ajouterBoite(TABLE_W / 2 - 0.72, 0.17, TABLE_L / 2 - 4.9, 0.08, 0.35, 8.6, matTable);
  // Déflecteur en haut du couloir pour renvoyer la bille sur le plateau
  var defl = ajouterBoite(TABLE_W / 2 - 0.35, 0.2, -TABLE_L / 2 + 0.7, 0.1, 0.4, 1.4, matTable);
  defl.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), Math.PI / 4);
  // Butee en bas du couloir : la bille repose dessus au lieu de glisser hors de la table
  ajouterBoite(TABLE_W / 2 - 0.35, 0.2, TABLE_L / 2 - 0.1, 0.6, 0.4, 0.14, matTable);

  // Couloirs inclinés au-dessus des flippers (guides)
  var gG = ajouterBoite(-1.85, 0.15, 3.15, 1.6, 0.3, 0.12, matTable);
  gG.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), -0.5);
  var gD = ajouterBoite(1.85, 0.15, 3.15, 1.6, 0.3, 0.12, matTable);
  gD.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), 0.5);

  // Bumpers physiques
  [[-1.2, -2.6], [1.2, -2.6], [0, -3.6]].forEach(function (p, i) {
    var b = new CANNON.Body({ mass: 0, material: matBumper });
    b.addShape(new CANNON.Cylinder(0.42, 0.42, 0.6, 12));
    b.position.set(p[0], 0.3, p[1]);
    b.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), Math.PI / 2);
    b.userData = { bumper: i, points: 100 };
    world.addBody(b);
  });

  // Cible etoile centrale (250 pts)
  var et = new CANNON.Body({ mass: 0, material: matBumper });
  et.addShape(new CANNON.Cylinder(0.32, 0.32, 0.5, 10));
  et.position.set(0, 0.25, -1.3);
  et.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), Math.PI / 2);
  et.userData = { points: 250, etoile: true };
  world.addBody(et);

  // Cibles triangles (200 pts)
  [[-2.0, -4.4], [0, -4.75], [2.0, -4.4]].forEach(function (p) {
    var c = new CANNON.Body({ mass: 0, material: matBumper });
    c.addShape(new CANNON.Cylinder(0.2, 0.2, 0.5, 8));
    c.position.set(p[0], 0.25, p[1]);
    c.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), Math.PI / 2);
    c.userData = { points: 200 };
    world.addBody(c);
  });

  // Bille
  ballBody = new CANNON.Body({ mass: 0.08, material: matBille });
  ballBody.addShape(new CANNON.Sphere(BALL_R));
  ballBody.linearDamping = 0.12;
  ballBody.angularDamping = 0.2;
  world.addBody(ballBody);
  ballBody.addEventListener('collide', function (e) {
    var autre = e.body;
    if (!autre.userData) return;
    if (autre.userData.bumper !== undefined) {
      toucherBumper(autre, autre.userData.bumper);
    } else if (autre.userData.points) {
      score += autre.userData.points;
      majHUD();
      if (autre.userData.etoile && etoileMesh) etoileMesh.userData.boost = 8;
    }
  });

  // Flippers : corps cinématiques pilotés en angle
  flipG = creerFlipper(-1.55, 3.55, matTable, -0.45, 0.55);
  flipD = creerFlipper(1.55, 3.55, matTable, Math.PI + 0.45, Math.PI - 0.55);

  placerBilleAuLanceur();
}

function ajouterBoite(x, y, z, sx, sy, sz, mat) {
  var b = new CANNON.Body({ mass: 0, material: mat });
  b.addShape(new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)));
  b.position.set(x, y, z);
  world.addBody(b);
  return b;
}

function creerFlipper(px, pz, mat, repos, actif) {
  var corps = new CANNON.Body({ mass: 0, material: mat, type: CANNON.Body.KINEMATIC });
  // Le pivot est à l'extrémité : on décale la forme
  corps.addShape(new CANNON.Box(new CANNON.Vec3(0.575, 0.08, 0.14)), new CANNON.Vec3(0.5, 0, 0));
  corps.position.set(px, 0.14, pz);
  world.addBody(corps);
  corps.userData = { pivotX: px, pivotZ: pz, angle: repos, repos: repos, actif: actif };
  corps.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), repos);
  return corps;
}

function placerBilleAuLanceur() {
  ballBody.position.set(TABLE_W / 2 - 0.31, BALL_R + 0.02, TABLE_L / 2 - 0.5);
  ballBody.velocity.set(0, 0, 0);
  ballBody.angularVelocity.set(0, 0, 0);
  pretALancer = true;
  enJeu = false;
  chargeLanceur = 0;
}

function toucherBumper(corps, idx) {
  // Impulsion radiale depuis le centre du bumper
  var dir = ballBody.position.vsub(corps.position);
  dir.y = 0;
  dir.normalize();
  ballBody.velocity.x += dir.x * 5.5;
  ballBody.velocity.z += dir.z * 5.5;
  score += 100;
  majHUD();
  // Flash visuel : le bumper gonfle brievement
  var g = bumperMeshes[idx];
  g.scale.setScalar(1.25);
  setTimeout(function () { g.scale.setScalar(1.0); }, 110);
}

// ============================================================
//  ENTREES
// ============================================================
function ecouterEntrees() {
  function debut(x, y) {
    var w = window.innerWidth, h = window.innerHeight;
    if (y > h * 0.75 && x > w * 0.72 && pretALancer) {
      lanceurAppuye = true;                 // zone lanceur : bas droite
    } else if (x < w / 2) {
      flipGCible = 1;
    } else {
      flipDCible = 1;
    }
  }
  function fin(x) {
    if (lanceurAppuye) { lancerBille(); lanceurAppuye = false; }
    if (x === undefined || x < window.innerWidth / 2) flipGCible = 0;
    if (x === undefined || x >= window.innerWidth / 2) flipDCible = 0;
  }
  function surBouton(e) {
    var t = e.target;
    return t && (t.id === 'themeBtn' || (t.closest && t.closest('#themeBtn')));
  }
  window.addEventListener('touchstart', function (e) {
    if (surBouton(e)) return;
    for (var i = 0; i < e.changedTouches.length; i++)
      debut(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
    e.preventDefault();
  }, { passive: false });
  window.addEventListener('touchend', function (e) {
    if (surBouton(e)) return;
    for (var i = 0; i < e.changedTouches.length; i++)
      fin(e.changedTouches[i].clientX);
    e.preventDefault();
  }, { passive: false });
  // Clavier (test sur PC) : flèches gauche/droite, espace = lanceur
  window.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') flipGCible = 1;
    if (e.key === 'ArrowRight') flipDCible = 1;
    if (e.key === ' ' && pretALancer) lanceurAppuye = true;
  });
  window.addEventListener('keyup', function (e) {
    if (e.key === 'ArrowLeft') flipGCible = 0;
    if (e.key === 'ArrowRight') flipDCible = 0;
    if (e.key === ' ' && lanceurAppuye) { lancerBille(); lanceurAppuye = false; }
  });
}

function lancerBille() {
  if (!pretALancer) return;
  var force = 14 + chargeLanceur * 9;
  ballBody.velocity.set(0, 0, -force);
  pretALancer = false;
  enJeu = true;
  enLancement = true;
  chargeLanceur = 0;
}

// ============================================================
//  BOUCLE
// ============================================================
function animer() {
  requestAnimationFrame(animer);
  var dt = Math.min(horloge.getDelta(), 1 / 30);

  // Charge du lanceur
  if (lanceurAppuye && chargeLanceur < 1) chargeLanceur = Math.min(1, chargeLanceur + dt * 1.2);

  // Flippers : interpolation d'angle + vitesse angulaire pour la physique
  majFlipper(flipG, flipGCible, dt);
  majFlipper(flipD, flipDCible, dt);

  // Guidage sur rail dans le couloir de lancement
  if (enLancement) {
    ballBody.position.x = LANE_X;
    ballBody.velocity.x = 0;
    if (ballBody.position.z < -3.9) enLancement = false;   // sortie du couloir
  }

  world.step(1 / 120, dt, 4);

  // Si la bille retombe dans le couloir pendant la partie, elle se repose
  // sur le lanceur : on repasse en mode "pret a tirer" sans perdre de bille
  if (enJeu && !enLancement && ballBody.position.x > TABLE_W / 2 - 0.68 &&
      ballBody.position.z > 4.3 && Math.abs(ballBody.velocity.z) < 0.6) {
    ballBody.position.set(LANE_X, BALL_R + 0.02, TABLE_L / 2 - 0.5);
    ballBody.velocity.set(0, 0, 0);
    pretALancer = true;
    enJeu = false;
    message('Pret a relancer', 1200);
  }

  // Bille perdue ?
  if (enJeu && ballBody.position.z > TABLE_L / 2 + 0.6 &&
      ballBody.position.x < TABLE_W / 2 - 0.68) {
    billes--;
    majHUD();
    if (billes <= 0) {
      message('GAME OVER — Score : ' + score, 3200);
      setTimeout(function () { score = 0; billes = 3; majHUD(); placerBilleAuLanceur(); }, 3200);
      enJeu = false;
    } else {
      message('Bille perdue !', 1500);
      placerBilleAuLanceur();
    }
  }
  // Sécurité anti-sortie
  if (Math.abs(ballBody.position.x) > TABLE_W || ballBody.position.y < -2) placerBilleAuLanceur();

  // Synchroniser le rendu
  ballMesh.position.copy(ballBody.position);
  ballMesh.quaternion.copy(ballBody.quaternion);
  if (haloMesh) {
    haloMesh.position.set(ballBody.position.x, 0.015, ballBody.position.z);
    var vx = ballBody.velocity.x, vz = ballBody.velocity.z;
    haloMesh.material.opacity = 0.35 + Math.min(0.5, Math.sqrt(vx * vx + vz * vz) * 0.04);
  }
  synchroFlipperMesh(flipG, flipGMesh, false);
  synchroFlipperMesh(flipD, flipDMesh, true);

  // Lanceur qui se comprime pendant la charge
  if (plungerMesh) {
    plungerMesh.scale.y = 1 - chargeLanceur * 0.25;
    plungerMesh.position.y = plungerBaseY - chargeLanceur * 0.27;
  }

  // Etoile qui tourne (plus vite quand touchee)
  if (etoileMesh) {
    var boost = etoileMesh.userData.boost || 0;
    etoileMesh.rotation.y += dt * (0.8 + boost);
    if (boost > 0) etoileMesh.userData.boost = Math.max(0, boost - dt * 6);
  }

  // Capture par le trou bonus : 500 pts et retour au lanceur
  if (enJeu) {
    var dx = ballBody.position.x - trouPos.x, dz = ballBody.position.z - trouPos.z;
    if (dx * dx + dz * dz < 0.09) {
      score += 500;
      majHUD();
      message('TROU BONUS +500 !', 1500);
      placerBilleAuLanceur();
    }
  }

  // Lampes qui scintillent
  var t = performance.now() * 0.003;
  for (var i = 0; i < lumieres.length; i++)
    lumieres[i].material.opacity = 0.55 + Math.sin(t + i * 1.3) * 0.45;

  renderer.render(scene, camera);
}

function majFlipper(corps, cible, dt) {
  var but = cible ? corps.userData.actif : corps.userData.repos;
  var a = corps.userData.angle;
  var vitesse = 22;
  var na = a + Math.max(-vitesse * dt, Math.min(vitesse * dt, but - a));
  corps.userData.angle = na;
  corps.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), na);
  // Vitesse angulaire pour que la bille reçoive l'énergie du coup
  corps.angularVelocity.set(0, (na - a) / Math.max(dt, 1e-4), 0);
}

function synchroFlipperMesh(corps, mesh, droite) {
  var a = corps.userData.angle;
  // Cote droit : le sprite est deja dessine pointant vers la gauche,
  // on retire le demi-tour du corps physique pour garder l'image a l'endroit
  var lacetSprite = droite ? a - Math.PI : a;
  mesh.rotation.set(-Math.PI / 2, lacetSprite, 0);   // ordre YXZ
  mesh.position.set(corps.userData.pivotX, 0.06, corps.userData.pivotZ);
  var off = new THREE.Vector3(Math.cos(a) * 0.55, 0, -Math.sin(a) * 0.55);
  mesh.position.x += off.x;
  mesh.position.z += off.z;
}

// ============================================================
//  HUD
// ============================================================
function majHUD() {
  document.getElementById('score').textContent = 'SCORE ' + score;
  document.getElementById('balls').textContent = 'BILLES ' + Math.max(billes, 0);
}
var msgTimer = null;
function message(txt, duree) {
  var el = document.getElementById('msg');
  el.textContent = txt;
  if (msgTimer) clearTimeout(msgTimer);
  msgTimer = setTimeout(function () { el.textContent = ''; }, duree || 2000);
}
