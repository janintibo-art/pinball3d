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
var BALL_R = 0.16;
var GRAVITY = 9.82;

var THEMES = [
  { nom: 'Pirate',    fichier: 'assets/themes/pirate.png',    couleur: 0x2a6a7a },
  { nom: 'Egypte',    fichier: 'assets/themes/egypte.png',    couleur: 0xc09040 },
  { nom: 'Jungle',    fichier: 'assets/themes/jungle.png',    couleur: 0x3f7a35 },
  { nom: 'Enfer',     fichier: 'assets/themes/enfer.png',     couleur: 0xff4400 },
  { nom: 'Steampunk', fichier: 'assets/themes/steampunk.png', couleur: 0xb08040 },
  { nom: 'Glace',     fichier: 'assets/themes/glace.png',     couleur: 0x4488ff },
  { nom: 'Medieval',  fichier: 'assets/themes/medieval.png',  couleur: 0x8877cc },
  { nom: 'Neon',      fichier: 'assets/themes/neon.png',      couleur: 0xff44cc },
  { nom: 'Espace',    fichier: 'assets/themes/espace.png',    couleur: 0x9944ff }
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
  var amb = new THREE.AmbientLight(0x404060, 1.2);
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
  var bois = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.8 });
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

  // Bille chromée
  var chrome = new THREE.MeshStandardMaterial({ color: 0xd8d8e0, roughness: 0.08, metalness: 1.0 });
  ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 24), chrome);
  ballMesh.castShadow = true;
  tableGroup.add(ballMesh);

  // Flippers
  var flipMat = new THREE.MeshStandardMaterial({ color: 0xff4433, roughness: 0.35, metalness: 0.25,
                                                  emissive: 0x551108, emissiveIntensity: 0.6 });
  var flipGeo = new THREE.BoxGeometry(1.15, 0.2, 0.3);
  flipGMesh = new THREE.Mesh(flipGeo, flipMat); flipGMesh.castShadow = true;
  flipDMesh = new THREE.Mesh(flipGeo, flipMat); flipDMesh.castShadow = true;
  tableGroup.add(flipGMesh); tableGroup.add(flipDMesh);

  // Bumpers (3)
  var positionsBumpers = [[-1.2, -2.6], [1.2, -2.6], [0, -3.6]];
  positionsBumpers.forEach(function (p) {
    var g = new THREE.Group();
    var base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.22, 24),
      new THREE.MeshStandardMaterial({ color: 0x222233, roughness: 0.5, metalness: 0.6 }));
    base.position.y = 0.11;
    var dome = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xff3333, roughness: 0.2, metalness: 0.2,
                                       emissive: 0x881111, emissiveIntensity: 0.8 }));
    dome.position.y = 0.22;
    g.add(base); g.add(dome);
    g.position.set(p[0], 0, p[1]);
    g.userData.dome = dome;
    tableGroup.add(g);
    bumperMeshes.push(g);
  });

  // Couloir du lanceur (mur intérieur droit)
  var murLanceur = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 8.6), bois);
  murLanceur.position.set(TABLE_W / 2 - 0.62, 0.17, TABLE_L / 2 - 4.3 - 0.6);
  tableGroup.add(murLanceur);

  // Guides inclinés au-dessus des flippers (visuel = physique)
  var matGuide = new THREE.MeshStandardMaterial({ color: 0xffaa33, roughness: 0.4, metalness: 0.4,
                                                  emissive: 0x442200, emissiveIntensity: 0.5 });
  var guideG = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.3, 0.12), matGuide);
  guideG.position.set(-1.85, 0.15, 3.15); guideG.rotation.y = -0.5; guideG.castShadow = true;
  tableGroup.add(guideG);
  var guideD = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.3, 0.12), matGuide);
  guideD.position.set(1.85, 0.15, 3.15); guideD.rotation.y = 0.5; guideD.castShadow = true;
  tableGroup.add(guideD);
  // Déflecteur en haut du couloir de lancement
  var defl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.4, 1.4), bois);
  defl.position.set(TABLE_W / 2 - 0.35, 0.2, -TABLE_L / 2 + 0.7);
  defl.rotation.y = Math.PI / 4;
  tableGroup.add(defl);

  // Petites lampes décoratives sur les côtés
  for (var i = 0; i < 6; i++) {
    var lampe = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0xffcc55, emissive: 0xffaa22, emissiveIntensity: 1.5 }));
    var cote = (i % 2 === 0) ? -1 : 1;
    lampe.position.set(cote * (TABLE_W / 2 - 0.15), 0.35, -TABLE_L / 2 + 1.2 + i * 1.5);
    tableGroup.add(lampe);
    lumieres.push(lampe);
  }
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
  bumperMeshes.forEach(function (b) {
    b.userData.dome.material.color.setHex(t.couleur);
    b.userData.dome.material.emissive.setHex(t.couleur);
  });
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
  ajouterBoite(TABLE_W / 2 - 0.62, 0.17, TABLE_L / 2 - 4.9, 0.08, 0.35, 8.6, matTable);
  // Déflecteur en haut du couloir pour renvoyer la bille sur le plateau
  var defl = ajouterBoite(TABLE_W / 2 - 0.35, 0.2, -TABLE_L / 2 + 0.7, 0.1, 0.4, 1.4, matTable);
  defl.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), Math.PI / 4);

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
    b.userData = { bumper: i };
    world.addBody(b);
  });

  // Bille
  ballBody = new CANNON.Body({ mass: 0.08, material: matBille });
  ballBody.addShape(new CANNON.Sphere(BALL_R));
  ballBody.linearDamping = 0.12;
  ballBody.angularDamping = 0.2;
  world.addBody(ballBody);
  ballBody.addEventListener('collide', function (e) {
    var autre = e.body;
    if (autre.userData && autre.userData.bumper !== undefined) {
      toucherBumper(autre, autre.userData.bumper);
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
  // Flash visuel
  var dome = bumperMeshes[idx].userData.dome;
  dome.material.emissiveIntensity = 3.0;
  setTimeout(function () { dome.material.emissiveIntensity = 0.8; }, 120);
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
  var force = 9 + chargeLanceur * 8;
  ballBody.velocity.set(0, 0, -force);
  pretALancer = false;
  enJeu = true;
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

  world.step(1 / 120, dt, 4);

  // Bille perdue ?
  if (enJeu && ballBody.position.z > TABLE_L / 2 + 0.6) {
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
  synchroFlipperMesh(flipG, flipGMesh);
  synchroFlipperMesh(flipD, flipDMesh);

  // Animation des lampes
  var t = performance.now() * 0.003;
  for (var i = 0; i < lumieres.length; i++)
    lumieres[i].material.emissiveIntensity = 1.2 + Math.sin(t + i) * 0.6;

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

function synchroFlipperMesh(corps, mesh) {
  var a = corps.userData.angle;
  mesh.rotation.set(0, a, 0);
  mesh.position.set(corps.userData.pivotX, 0.14, corps.userData.pivotZ);
  // Décaler le mesh pour que le pivot soit à l'extrémité (comme la forme physique)
  var off = new THREE.Vector3(0.5, 0, 0).applyEuler(mesh.rotation);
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
