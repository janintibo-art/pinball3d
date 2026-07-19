# Pinball 3D — APK Android natif via GitHub Actions

Jeu de flipper 3D (three.js + physique cannon.js) dans une application Android native (WebView).
L'APK est compilé automatiquement par GitHub Actions à chaque push sur `main`.

## Contenu

```
pinball3d/
├── .github/workflows/build-apk.yml    → compilation automatique de l'APK
├── settings.gradle / build.gradle     → configuration Gradle (AGP 8.5, SDK 34)
├── app/
│   ├── build.gradle
│   └── src/main/
│       ├── AndroidManifest.xml
│       ├── java/com/pinball3d/game/MainActivity.java   → WebView plein écran
│       ├── res/values/strings.xml
│       └── assets/www/
│           ├── index.html             → interface du jeu
│           ├── game.js                → moteur du flipper 3D
│           ├── libs/                  → three.js & cannon.js (téléchargés par le workflow)
│           └── assets/
│               ├── themes/            → 9 plateaux (pirate, egypte, jungle, enfer,
│               │                        steampunk, glace, medieval, neon, espace)
│               ├── sprites/           → planche d'éléments + bille
│               └── model/citadelle.glb → décor 3D (Meshy)
```

## Installation dans Termux

```bash
pkg update -y && pkg upgrade -y
pkg install -y git gh unzip
termux-setup-storage        # autoriser l'accès au stockage (une seule fois)
```

## Connexion à GitHub

```bash
gh auth login
# Choisir : GitHub.com → HTTPS → Login with a web browser
# Copier le code affiché, ouvrir le lien, coller le code
```

## Décompresser le zip et créer le dépôt

```bash
cd ~
unzip ~/storage/downloads/pinball3d.zip
cd pinball3d
git init -b main
git add .
git commit -m "Pinball 3D - version initiale"
gh repo create pinball3d --public --source=. --push
```

## Récupérer l'APK

1. Ouvrir `https://github.com/VOTRE_PSEUDO/pinball3d/actions`
2. Attendre la fin du workflow **Build APK Pinball 3D** (~3-5 min)
3. Ouvrir le run → section **Artifacts** → télécharger `pinball3d-apk`
4. Dézipper, installer `app-debug.apk` sur le téléphone

Ou directement depuis Termux :

```bash
gh run watch                                  # suivre la compilation
gh run download -n pinball3d-apk -D ~/storage/downloads/
```

## Commandes du jeu

- Moitié gauche de l'écran → flipper gauche
- Moitié droite → flipper droit
- Bas-droite (maintenir puis relâcher) → lanceur
- Bouton "Theme" → changer de plateau (9 thèmes)

## Notes

- L'APK fait ~80 Mo (le décor GLB pèse 49 Mo). Pour un APK plus léger,
  supprimer `app/src/main/assets/www/assets/model/citadelle.glb`.
- Le fichier GLB fait moins de 100 Mo : il passe sur GitHub sans Git LFS.
- Pour un APK signé (release), il faudra ajouter une clé de signature.
