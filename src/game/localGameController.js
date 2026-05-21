
import * as CANNON from 'cannon-es';

// --- 오디오 설정 ---
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

        const SoundFX = {
            playTone: (freq, type, duration, vol = 0.1, sweep = false) => {
                if (audioCtx.state === 'suspended') audioCtx.resume();
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.type = type;
                osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
                if (sweep) osc.frequency.exponentialRampToValueAtTime(freq * 0.1, audioCtx.currentTime + duration);
                gain.gain.setValueAtTime(vol, audioCtx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
                osc.connect(gain); gain.connect(audioCtx.destination);
                osc.start(); osc.stop(audioCtx.currentTime + duration);
            },
            playClick: () => SoundFX.playTone(600, 'sine', 0.05, 0.1),
            playWoodThud: () => {
                SoundFX.playTone(150, 'triangle', 0.2, 0.3, true);
                SoundFX.playTone(80, 'sine', 0.3, 0.4, true); // Deep bass
            },
            playDiceClack: () => {
                const pitch = 1000 + Math.random() * 500;
                SoundFX.playTone(pitch, 'square', 0.03, 0.05);
            },
            playHeartbeat: () => {
                SoundFX.playTone(60, 'sine', 0.4, 0.8, true);
                setTimeout(() => SoundFX.playTone(55, 'sine', 0.5, 0.8, true), 250);
            },
            playTensionDrone: () => {
                SoundFX.playTone(40, 'sawtooth', 3.0, 0.15); // Low ominous drone
            },
            playSlam: () => {
                SoundFX.playTone(100, 'square', 0.5, 0.5, true);
                SoundFX.playTone(50, 'sawtooth', 0.8, 0.6, true);
            }
        };

        // UI 클릭 소리
        document.addEventListener('mousedown', (e) => {
            if (e.target.tagName === 'BUTTON' || e.target.closest('button')) SoundFX.playClick();
        });

        // --- 게임 로직 ---
        const NAMES = ["검은수염", "앤 보니", "칼리코 잭", "찰스 베인", "메리 리드", "바르톨로뮤", "캡틴 키드"];
        const AI_DIFFICULTY = { EASY: 'easy', NORMAL: 'normal', HARD: 'hard' };

        class Player {
            constructor(id, name, isHuman, totalDice, lives) {
                this.id = id; this.name = name; this.isHuman = isHuman;
                this.totalDice = totalDice; this.lives = lives; this.dice = [];
                this.isEliminated = false;
                this.seatPosition = null; this.cupMesh = null; this.diceMeshes = []; this.nameplateElem = null;
            }
            rollDice() {
                this.dice = [];
                for (let i = 0; i < this.totalDice; i++) this.dice.push(Math.floor(Math.random() * 6) + 1);
                this.dice.sort((a, b) => a - b);
            }
            loseLife() {
                this.lives--;
                if (this.lives <= 0) { this.isEliminated = true; this.totalDice = 0; this.dice = []; }
                this.updateNameplate();
            }
            updateNameplate() {
                if (!this.nameplateElem) return;
                let livesStr = '🩸'.repeat(Math.max(0, this.lives));
                if (this.isEliminated) livesStr = '💀 사망';
                this.nameplateElem.querySelector('.lives').innerHTML = livesStr;
            }
            setStatus(text) {
                if (!this.nameplateElem) return;
                this.nameplateElem.querySelector('.status').innerHTML = text;
            }
        }

        class GameState {
            constructor() {
                this.players = []; this.currentPlayerIndex = 0; this.currentBid = null;
                this.roundNumber = 1; this.state = 'MENU';
                this.config = { numPlayers: 4, dicePerPlayer: 5, lives: 3, difficulty: AI_DIFFICULTY.NORMAL };
            }
            init() {
                this.players = []; this.roundNumber = 1;
                this.players.push(new Player(0, "당신 (플레이어)", true, this.config.dicePerPlayer, this.config.lives));
                let availableNames = [...NAMES].sort(() => 0.5 - Math.random());
                for (let i = 1; i < this.config.numPlayers; i++) {
                    this.players.push(new Player(i, availableNames.pop(), false, this.config.dicePerPlayer, this.config.lives));
                }
                this.currentPlayerIndex = 0;
            }
            getActivePlayers() { return this.players.filter(p => !p.isEliminated); }
            getTotalDiceInPlay() { return this.getActivePlayers().reduce((sum, p) => sum + p.totalDice, 0); }
            nextTurn() {
                let safety = 0;
                do {
                    this.currentPlayerIndex = (this.currentPlayerIndex + 1) % this.players.length;
                    safety++;
                } while (this.players[this.currentPlayerIndex].isEliminated && safety < 10);
            }
        }

        const game = new GameState();
        window.game = game;
        window.__BONEDICE_MULTIPLAYER_ACTIVE = false;
        window.__BONEDICE_MULTIPLAYER_ACTION_HANDLER = null;
        window.__BONEDICE_PENDING_ROOM_CONTEXT = null;
        window.__BONEDICE_LAST_SERVER_STATE = null;
        window.__BONEDICE_LAST_ROULETTE_KEY = null;
        window.__BONEDICE_LAST_ROUND_END_KEY = null;

        // --- Three.js & 고퀄리티 렌더링 세팅 ---
        const scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(0x050508, 0.04);

        const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
        const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // 성능 최적화
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.2;
        document.getElementById('game-container').appendChild(renderer.domElement);

        // 후처리 (Post-Processing - Bloom for glowing dice & intense dramatic lighting)
        const composer = new THREE.EffectComposer(renderer);
        const renderPass = new THREE.RenderPass(scene, camera);
        composer.addPass(renderPass);

        const bloomPass = new THREE.UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.5, 0.4, 0.85);
        bloomPass.threshold = 0.6; // 밝은 것만 빛나게
        bloomPass.strength = 0.8;
        bloomPass.radius = 0.5;
        composer.addPass(bloomPass);

        // 조명 (어둡고 극적인 램브란트 라이팅)
        const ambientLight = new THREE.AmbientLight(0x1a1a24, 0.3);
        scene.add(ambientLight);

        const centerLight = new THREE.PointLight(0xffa555, 2.5, 15);
        centerLight.position.set(0, 3, 0);
        centerLight.castShadow = true;
        centerLight.shadow.mapSize.width = 2048;
        centerLight.shadow.mapSize.height = 2048;
        centerLight.shadow.bias = -0.0005;
        scene.add(centerLight);

        const rimLight = new THREE.DirectionalLight(0x4466aa, 1.5);
        rimLight.position.set(-5, 5, -8);
        scene.add(rimLight);

        // --- 물리 엔진 세팅 (Cannon-es) ---
        const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -15, 0) });
        world.broadphase = new CANNON.SAPBroadphase(world);
        world.solver.iterations = 20;

        const matDicePhysics = new CANNON.Material({ friction: 0.3, restitution: 0.5 });
        const matTablePhysics = new CANNON.Material({ friction: 0.6, restitution: 0.2 });
        const diceTableContact = new CANNON.ContactMaterial(matDicePhysics, matTablePhysics, { friction: 0.5, restitution: 0.3 });
        const diceDiceContact = new CANNON.ContactMaterial(matDicePhysics, matDicePhysics, { friction: 0.3, restitution: 0.6 });
        world.addContactMaterial(diceTableContact);
        world.addContactMaterial(diceDiceContact);

        // 테이블 바닥
        const groundBody = new CANNON.Body({ mass: 0, material: matTablePhysics });
        groundBody.addShape(new CANNON.Plane());
        groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
        groundBody.position.set(0, 0, 0);
        world.addBody(groundBody);

        // 테이블 벽 (주사위 안 떨어지게)
        for (let i = 0; i < 16; i++) {
            const angle = (Math.PI * 2 / 16) * i;
            const wallBody = new CANNON.Body({ mass: 0, material: matTablePhysics });
            wallBody.addShape(new CANNON.Box(new CANNON.Vec3(0.5, 5, 2)));
            wallBody.position.set(Math.cos(angle) * 4.8, 0, Math.sin(angle) * 4.8);
            wallBody.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), -angle);
            world.addBody(wallBody);
        }

        function getDiceFace(body) {
            const q = new THREE.Quaternion(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
            const normals = [
                { face: 1, v: new THREE.Vector3(0, 0, 1) },
                { face: 6, v: new THREE.Vector3(0, 0, -1) },
                { face: 2, v: new THREE.Vector3(0, 1, 0) },
                { face: 5, v: new THREE.Vector3(0, -1, 0) },
                { face: 3, v: new THREE.Vector3(1, 0, 0) },
                { face: 4, v: new THREE.Vector3(-1, 0, 0) }
            ];
            let maxDot = -Infinity;
            let topFace = 1;
            const up = new THREE.Vector3(0, 1, 0);
            normals.forEach(n => {
                const v = n.v.clone().applyQuaternion(q);
                const dot = v.dot(up);
                if (dot > maxDot) { maxDot = dot; topFace = n.face; }
            });
            return topFace;
        }

        // 절차적 텍스처 생성 (나무 테이블 무늬)
        function createWoodTexture() {
            const canvas = document.createElement('canvas');
            canvas.width = 512; canvas.height = 512;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#2c1e16'; ctx.fillRect(0, 0, 512, 512);
            for (let i = 0; i < 200; i++) {
                ctx.strokeStyle = `rgba(0,0,0,${Math.random() * 0.3})`;
                ctx.lineWidth = Math.random() * 5 + 1;
                ctx.beginPath();
                const r = Math.random() * 256;
                ctx.arc(256, 256, r, 0, Math.PI * 2);
                ctx.stroke();
            }
            const tex = new THREE.CanvasTexture(canvas);
            tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
            return tex;
        }

        // 재질 (고급 물리 기반 렌더링)
        const woodTex = createWoodTexture();
        const matTable = new THREE.MeshPhysicalMaterial({ map: woodTex, color: 0x4a2e1b, roughness: 0.7, metalness: 0.1, clearcoat: 0.2 });
        const matLeather = new THREE.MeshPhysicalMaterial({ color: 0x110a05, roughness: 0.9, metalness: 0.1 });
        const matGold = new THREE.MeshPhysicalMaterial({ color: 0xffd700, roughness: 0.2, metalness: 1.0, clearcoat: 0.5 });

        // 주사위 재질 (뼈/상아 느낌 + 빛나는 점)
        const matDiceBase = new THREE.MeshPhysicalMaterial({ color: 0xe0d8c8, roughness: 0.3, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.2 });
        const matDiceDots = new THREE.MeshBasicMaterial({ color: 0x050505 }); // 어두운 점
        const matDiceDotsGlow = new THREE.MeshBasicMaterial({ color: 0xffaa00 }); // 밝게 빛나는 점 (결과 공개시)

        // 강조용 주사위 재질 (조명의 영향을 전혀 받지 않고 항상 선명한 색을 유지하는 BasicMaterial 적용)
        const matDiceHighlight = new THREE.MeshBasicMaterial({
            color: 0xffb700 // 따뜻하고 쨍한 황금색 (주변의 붉은 빛에 먹히지 않음)
        });

        // 테이블 생성
        const tableRadius = 5;
        const table = new THREE.Mesh(new THREE.CylinderGeometry(tableRadius, tableRadius, 0.5, 64), matTable);
        table.position.y = -0.25; table.receiveShadow = true;
        scene.add(table);

        const tableRim = new THREE.Mesh(new THREE.TorusGeometry(tableRadius, 0.2, 32, 64), matLeather);
        tableRim.rotation.x = Math.PI / 2; tableRim.receiveShadow = true;
        scene.add(tableRim);

        const centerRune = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.01, 32), new THREE.MeshBasicMaterial({ color: 0xaa5500, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending }));
        centerRune.position.y = 0.01;
        scene.add(centerRune);

        // 공기 중 먼지/불티 파티클
        const dustGeo = new THREE.BufferGeometry();
        const dustCount = 300;
        const dustPos = new Float32Array(dustCount * 3);
        for (let i = 0; i < dustCount * 3; i++) dustPos[i] = (Math.random() - 0.5) * 15;
        dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
        const dustMat = new THREE.PointsMaterial({ color: 0xffaa55, size: 0.06, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending });
        const dustParticles = new THREE.Points(dustGeo, dustMat);
        scene.add(dustParticles);

        // 주사위 모델 생성 함수
        function createDiceMesh() {
            const group = new THREE.Group();
            const size = 0.45;
            // 살짝 둥근 느낌을 주기 위해 높은 세그먼트
            const boxGeo = new THREE.BoxGeometry(size, size, size, 4, 4, 4);
            const box = new THREE.Mesh(boxGeo, matDiceBase.clone());
            box.castShadow = true; box.receiveShadow = true;
            group.add(box);

            const dotGeo = new THREE.CircleGeometry(size * 0.12, 16);
            const offset = size / 2 + 0.005; const dOff = size * 0.25;

            function addDot(x, y, z, rotX, rotY, name) {
                const dot = new THREE.Mesh(dotGeo, matDiceDots.clone());
                dot.position.set(x, y, z); dot.rotation.set(rotX, rotY, 0);
                dot.name = "dot"; // 식별용
                group.add(dot);
            }

            addDot(0, 0, offset, 0, 0); // 1
            addDot(-dOff, -dOff, -offset, Math.PI, 0); addDot(-dOff, 0, -offset, Math.PI, 0); addDot(-dOff, dOff, -offset, Math.PI, 0); addDot(dOff, -dOff, -offset, Math.PI, 0); addDot(dOff, 0, -offset, Math.PI, 0); addDot(dOff, dOff, -offset, Math.PI, 0); // 6
            addDot(-dOff, offset, -dOff, -Math.PI / 2, 0); addDot(dOff, offset, dOff, -Math.PI / 2, 0); // 2
            addDot(-dOff, -offset, -dOff, Math.PI / 2, 0); addDot(dOff, -offset, -dOff, Math.PI / 2, 0); addDot(0, -offset, 0, Math.PI / 2, 0); addDot(-dOff, -offset, dOff, Math.PI / 2, 0); addDot(dOff, -offset, dOff, Math.PI / 2, 0); // 5
            addDot(offset, -dOff, -dOff, 0, Math.PI / 2); addDot(offset, 0, 0, 0, Math.PI / 2); addDot(offset, dOff, dOff, 0, Math.PI / 2); // 3
            addDot(-offset, -dOff, -dOff, 0, -Math.PI / 2); addDot(-offset, -dOff, dOff, 0, -Math.PI / 2); addDot(-offset, dOff, -dOff, 0, -Math.PI / 2); addDot(-offset, dOff, dOff, 0, -Math.PI / 2); // 4

            return group;
        }

        const faceRotations = {
            1: { x: -Math.PI / 2, y: 0, z: 0 },
            2: { x: 0, y: 0, z: 0 },
            3: { x: 0, y: 0, z: Math.PI / 2 },
            4: { x: 0, y: 0, z: -Math.PI / 2 },
            5: { x: Math.PI, y: 0, z: 0 },
            6: { x: Math.PI / 2, y: 0, z: 0 }
        };

        // 가죽 주사위 컵 생성 (주사위 5개가 들어갈 수 있도록 크기 확장)
        function createCup() {
            const cupGroup = new THREE.Group();
            const cupGeo = new THREE.CylinderGeometry(0.9, 1.2, 1.6, 32, 1, false);
            const cup = new THREE.Mesh(cupGeo, matLeather);
            cup.castShadow = true;

            const innerMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
            const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 1.18, 1.59, 32), innerMat);
            cup.add(inner);

            const rim = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.05, 16, 32), matGold);
            rim.position.y = 0.8; rim.rotation.x = Math.PI / 2;
            cup.add(rim);

            cupGroup.add(cup);
            cupGroup.rotation.x = Math.PI;
            cupGroup.position.y = 0.8; // 테이블 위
            return cupGroup;
        }

        // 카메라 연출 위치 프리셋 (다인원 플레이 시 전체가 보이도록 시야각과 거리 대폭 확장)
        const CamPos = {
            MENU: { p: new THREE.Vector3(0, 7, 10), t: new THREE.Vector3(0, 0, 0), fov: 50 },
            PLAYER: { p: new THREE.Vector3(0, 6.5, 9.5), t: new THREE.Vector3(0, -0.5, -1), fov: 50 }, // 6인도 한눈에 들어오게 변경
            REVEAL: { p: new THREE.Vector3(0, 11, 0.1), t: new THREE.Vector3(0, 0, 0), fov: 55 }, // 탑뷰 높이 상향
            CHALLENGE: { p: new THREE.Vector3(0, 2.5, 4), t: new THREE.Vector3(0, 0.5, 0), fov: 25 } // 극적 줌
        };

        let currentCamTarget = new THREE.Vector3();
        let currentCamPreset = null;

        function getResponsiveFOV(baseFov) {
            const aspect = window.innerWidth / window.innerHeight;
            if (aspect < 1) { // 모바일 등 세로 모드일 때 좌우가 안 짤리도록 FOV를 넓힘
                const rad = baseFov * Math.PI / 360;
                const newRad = Math.atan(Math.tan(rad) / aspect);
                return Math.min(newRad * 360 / Math.PI, 105); // 최대 105도로 제한 (어안렌즈 왜곡 방지)
            }
            return baseFov;
        }

        function moveCamera(preset, duration = 1500, easing = TWEEN.Easing.Cubic.InOut, onComplete = null) {
            currentCamPreset = preset;
            new TWEEN.Tween(camera.position)
                .to({ x: preset.p.x, y: preset.p.y, z: preset.p.z }, duration)
                .easing(easing).start();

            new TWEEN.Tween(currentCamTarget)
                .to({ x: preset.t.x, y: preset.t.y, z: preset.t.z }, duration)
                .easing(easing)
                .onUpdate(() => camera.lookAt(currentCamTarget))
                .onComplete(() => { if (onComplete) onComplete(); }).start();

            new TWEEN.Tween(camera)
                .to({ fov: getResponsiveFOV(preset.fov) }, duration)
                .easing(easing)
                .onUpdate(() => camera.updateProjectionMatrix()).start();
        }

        function shakeCamera(intensity = 0.3, duration = 500) {
            const origP = camera.position.clone();
            const origT = currentCamTarget.clone();
            let time = 0;
            const step = 20;
            const t = new TWEEN.Tween({ val: 0 }).to({ val: 1 }, duration).onUpdate(() => {
                const damp = 1 - (time / duration);
                camera.position.x = origP.x + (Math.random() - 0.5) * intensity * damp;
                camera.position.y = origP.y + (Math.random() - 0.5) * intensity * damp;
                currentCamTarget.x = origT.x + (Math.random() - 0.5) * intensity * damp;
                camera.lookAt(currentCamTarget);
                time += step;
            }).onComplete(() => {
                camera.position.copy(origP); currentCamTarget.copy(origT); camera.lookAt(currentCamTarget);
            }).start();
        }

        // --- UI 컨트롤러 ---
        const UI = {
            log: document.getElementById('event-log'),
            screens: { menu: document.getElementById('main-menu'), hud: document.getElementById('game-hud'), result: document.getElementById('round-result-screen'), gameOver: document.getElementById('game-over-screen'), pause: document.getElementById('pause-screen') },
            bidInputs: { qty: document.getElementById('bid-qty'), faceContainer: document.getElementById('face-selector'), display: document.getElementById('current-bid-display') },
            myDiceContainer: document.getElementById('my-dice-container'),
            myDiceDisplay: document.getElementById('my-dice-display'),
            buttons: { start: document.getElementById('btn-start'), bid: document.getElementById('btn-bid'), challenge: document.getElementById('btn-challenge'), nextRound: document.getElementById('btn-next-round'), restart: document.getElementById('btn-restart'), resume: document.getElementById('btn-resume'), surrender: document.getElementById('btn-surrender') },
            centerMsg: document.getElementById('center-message'),

            getDieHTML(face) {
                let dots = '';
                for (let i = 0; i < face; i++) dots += '<div class="dot"></div>';
                return `<span class="inline-die face-${face}">${dots}</span>`;
            },
            showScreen(name) {
                Object.values(this.screens).forEach(s => s.classList.add('hidden'));
                if (this.screens[name]) this.screens[name].classList.remove('hidden');
            },
            addLog(msg, type = 'normal') {
                const entry = document.createElement('div');
                entry.className = `log-entry ${type}`; entry.innerHTML = msg;
                this.log.appendChild(entry);
                this.log.scrollTop = this.log.scrollHeight;
                if (this.log.children.length > 6) this.log.removeChild(this.log.firstChild);
            },
            clearLog() { this.log.innerHTML = ''; },
            showDramaticMessage(text, isRed = false) {
                this.centerMsg.innerText = text;
                this.centerMsg.style.color = isRed ? '#ff2222' : '#ffffff';
                this.centerMsg.classList.remove('msg-animate');
                void this.centerMsg.offsetWidth; // trigger reflow
                this.centerMsg.classList.add('msg-animate');
            },
            renderMyDice(dice) {
                this.myDiceDisplay.innerHTML = '';
                dice.forEach(val => {
                    const die = document.createElement('div');
                    die.className = `display-die face-${val}`;
                    for (let i = 0; i < val; i++) {
                        const dot = document.createElement('div'); dot.className = 'dot'; die.appendChild(dot);
                    }
                    this.myDiceDisplay.appendChild(die);
                });
                this.myDiceContainer.classList.remove('opacity-0', 'translate-y-4');
            },
            hideMyDice() {
                this.myDiceContainer.classList.add('opacity-0', 'translate-y-4');
            },
            buildDiceFaceSelector() {
                this.bidInputs.faceContainer.innerHTML = '';
                for (let i = 1; i <= 6; i++) {
                    const btn = document.createElement('button');
                    btn.className = `dice-btn face-${i}`; btn.dataset.val = i;
                    for (let j = 0; j < i; j++) {
                        const dot = document.createElement('div'); dot.className = 'dot'; btn.appendChild(dot);
                    }
                    btn.onclick = () => {
                        document.querySelectorAll('.dice-btn').forEach(b => b.classList.remove('selected'));
                        btn.classList.add('selected'); SoundFX.playClick(); validateInputs();
                    };
                    this.bidInputs.faceContainer.appendChild(btn);
                }
                this.bidInputs.faceContainer.children[1].classList.add('selected'); // default 2
            },
            getBidInput() {
                const qty = parseInt(this.bidInputs.qty.innerText);
                const faceBtn = document.querySelector('.dice-btn.selected');
                return { qty, face: faceBtn ? parseInt(faceBtn.dataset.val) : 2 };
            },
            setBidInput(qty, face) {
                this.bidInputs.qty.innerText = qty;
                document.querySelectorAll('.dice-btn').forEach(b => b.classList.remove('selected'));
                const btn = document.querySelector(`.dice-btn[data-val="${face}"]`);
                if (btn) btn.classList.add('selected');
            }
        };

        // UI 버튼 로직
        document.getElementById('qty-up').onclick = () => { UI.bidInputs.qty.innerText = Math.min(parseInt(UI.bidInputs.qty.innerText) + 1, game.getTotalDiceInPlay()); SoundFX.playClick(); validateInputs(); };
        document.getElementById('qty-down').onclick = () => { UI.bidInputs.qty.innerText = Math.max(parseInt(UI.bidInputs.qty.innerText) - 1, 1); SoundFX.playClick(); validateInputs(); };

        function validateInputs() {
            if (window.__BONEDICE_MULTIPLAYER_ACTIVE) {
                const serverState = window.__BONEDICE_LAST_SERVER_STATE;
                const isMyTurn = serverState?.gameState?.phase === 'BETTING'
                    && serverState.gameState.turnOwnerPlayerId === serverState.selfPlayerId;
                if (!isMyTurn) {
                    UI.buttons.bid.disabled = true;
                    return;
                }

                const input = UI.getBidInput();
                const currentBid = serverState.gameState.currentBid;
                let isHigher = true;
                if (currentBid) {
                    if (input.qty < currentBid.quantity) isHigher = false;
                    else if (input.qty === currentBid.quantity && input.face <= currentBid.faceValue) isHigher = false;
                }
                UI.buttons.bid.disabled = !isHigher;
                return;
            }

            if (game.state !== 'PLAYING' || !game.players[game.currentPlayerIndex].isHuman) return;
            const input = UI.getBidInput();

            let isHigher = true;
            if (game.currentBid) {
                if (input.qty < game.currentBid.quantity) isHigher = false;
                else if (input.qty === game.currentBid.quantity && input.face <= game.currentBid.faceValue) isHigher = false;
            }
            UI.buttons.bid.disabled = !isHigher;
        }

        // --- 씬 구성 및 렌더링 로직 ---
        function setupSceneForPlayers() {
            document.getElementById('nameplates-container').innerHTML = '';

            const numPlayers = game.players.length;
            const angleStep = (Math.PI * 2) / numPlayers;

            game.players.forEach((p, index) => {
                let angle = (Math.PI / 2) - (index * angleStep);
                const distance = 3.2; // 테이블 중심에서 거리
                p.seatPosition = new THREE.Vector3(Math.cos(angle) * distance, 0, Math.sin(angle) * distance);

                const cup = createCup();
                cup.position.copy(p.seatPosition);
                scene.add(cup);
                p.cupMesh = cup;

                // 물리적인 투명 컵(배리어) 생성 (주사위가 못 빠져나가게 크기 확장)
                const cupRadius = 0.95;
                const numSegments = 12;
                p.barrierBodies = [];
                for (let i = 0; i < numSegments; i++) {
                    const segAngle = (Math.PI * 2 / numSegments) * i;
                    const barrierBody = new CANNON.Body({ mass: 0, material: matTablePhysics });
                    barrierBody.addShape(new CANNON.Box(new CANNON.Vec3(0.3, 1.5, 0.05)));
                    const bx = p.seatPosition.x + Math.cos(segAngle) * cupRadius;
                    const bz = p.seatPosition.z + Math.sin(segAngle) * cupRadius;
                    barrierBody.position.set(bx, 1.5, bz);
                    barrierBody.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), -segAngle);
                    world.addBody(barrierBody);
                    p.barrierBodies.push(barrierBody);
                }

                p.diceMeshes = [];
                p.diceBodies = [];
                for (let i = 0; i < 6; i++) {
                    const die = createDiceMesh();
                    die.visible = false; scene.add(die);
                    p.diceMeshes.push(die);

                    const boxShape = new CANNON.Box(new CANNON.Vec3(0.225, 0.225, 0.225));
                    const diceBody = new CANNON.Body({ mass: 1, material: matDicePhysics });
                    diceBody.addShape(boxShape);
                    diceBody.linearDamping = 0.4;
                    diceBody.angularDamping = 0.4;
                    world.addBody(diceBody);
                    p.diceBodies.push(diceBody);
                    diceBody.sleep();
                    diceBody.position.set(0, -10, 0);
                }

                const np = document.createElement('div');
                np.className = 'nameplate';
                np.innerHTML = `<div class="name">${p.name}</div><div class="lives"></div><div class="status"></div>`;
                document.getElementById('nameplates-container').appendChild(np);
                p.nameplateElem = np;
                p.updateNameplate();
            });
        }

        function updateNameplatePositions() {
            game.players.forEach(p => {
                if (!p.nameplateElem || p.isEliminated) {
                    if (p.nameplateElem) p.nameplateElem.style.display = 'none'; return;
                }
                p.nameplateElem.style.display = 'block';

                const pos = p.seatPosition.clone();
                pos.y += 1.8; // 캐릭터 위쪽
                pos.project(camera);

                const x = (pos.x * .5 + .5) * window.innerWidth;
                const y = (pos.y * -.5 + .5) * window.innerHeight;
                p.nameplateElem.style.left = `${x}px`; p.nameplateElem.style.top = `${y}px`;

                if (!window.__BONEDICE_MULTIPLAYER_ACTIVE) {
                    if (game.state === 'PLAYING' && game.currentPlayerIndex === p.id) p.nameplateElem.classList.add('active-turn');
                    else p.nameplateElem.classList.remove('active-turn');
                }
            });
        }

        // --- MSG: 극강의 주사위 굴림 연출 (물리 시뮬레이션 페이크) ---
        function animateDiceRoll(player, isHuman, onComplete) {
            // 컵 덜그럭거리는 소리
            for(let i=0; i<5; i++) {
                setTimeout(() => SoundFX.playTone(300 + Math.random()*200, 'triangle', 0.05, 0.1), i * 100);
            }

            // 컵 흔들기 (들어올리지 않음)
            new TWEEN.Tween(player.cupMesh.position)
                .to({ y: 0.8, x: player.seatPosition.x + (Math.random()*0.2-0.1), z: player.seatPosition.z + (Math.random()*0.2-0.1) }, 100)
                .yoyo(true).repeat(5)
                .onComplete(() => {
                    // 원래 위치로 복귀
                    player.cupMesh.position.set(player.seatPosition.x, 0.7, player.seatPosition.z);
                    SoundFX.playWoodThud(); // 컵 내려놓는 소리

                    // 주사위 투척 (컵 내부의 좁은 공간으로 강하게 떨어뜨림)
                    player.diceMeshes.forEach((die, idx) => {
                        if (idx >= player.totalDice) return;
                        die.visible = false; // 다른 사람에게 안 보이도록 숨김!
                        
                        const body = player.diceBodies[idx];
                        body.wakeUp();
                        
                        const startX = player.seatPosition.x + (Math.random() - 0.5) * 0.2;
                        const startZ = player.seatPosition.z + (Math.random() - 0.5) * 0.2;
                        body.position.set(startX, 1.0 + Math.random() * 0.5, startZ);
                        
                        // 바닥으로 꽂기 (컵 안에서 부딪힘)
                        body.velocity.set((Math.random()-0.5)*2, -5, (Math.random()-0.5)*2);
                        body.angularVelocity.set((Math.random()-0.5)*50, (Math.random()-0.5)*50, (Math.random()-0.5)*50);
                    });

                    const startTime = Date.now();

                    let settleCheck = setInterval(() => {
                        let allSettled = true;
                        player.diceBodies.forEach((body, idx) => {
                            if (idx >= player.totalDice) return;
                            if (body.velocity.lengthSquared() > 0.05 || body.angularVelocity.lengthSquared() > 0.05) {
                                allSettled = false;
                            }
                        });
                        
                        if (allSettled || Date.now() - startTime > 2000) {
                            clearInterval(settleCheck);
                            // 강제 정지 및 실제 난수 값(player.dice)에 맞춰 물리 주사위 방향 교정
                            player.diceBodies.forEach((body, idx) => {
                                body.velocity.set(0,0,0);
                                body.angularVelocity.set(0,0,0);
                                if (idx < player.totalDice) {
                                    const tFace = player.dice[idx];
                                    const rot = faceRotations[tFace];
                                    const randY = Math.random() * Math.PI * 2;
                                    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot.x, randY, rot.z, 'YXZ'));
                                    body.quaternion.copy(q);
                                }
                            });
                            
                            // 내 턴일 경우에만 나만 보이게 컵을 살짝 들어올림 (Peek 연출)
                            if (isHuman) {
                                player.diceMeshes.forEach((die, idx) => {
                                    if (idx >= player.totalDice) return;
                                    die.visible = true; // 내 주사위만 렌더링 활성화
                                });
                                
                                // 카메라 쪽으로 컵 살짝 눕히고 열기
                                const peekDir = getSeatOutwardDirection(player);
                                const peekTilt = 0.8;

                                new TWEEN.Tween(player.cupMesh.position)
                                    .to({
                                        y: 1.3,
                                        x: player.seatPosition.x + peekDir.x * 0.6,
                                        z: player.seatPosition.z + peekDir.z * 0.6
                                    }, 600)
                                    .easing(TWEEN.Easing.Quadratic.Out).start();
                                
                                const peekQuaternion = getCupPeekQuaternion(player, peekTilt);
                                new TWEEN.Tween(player.cupMesh.quaternion)
                                    .to({
                                        x: peekQuaternion.x,
                                        y: peekQuaternion.y,
                                        z: peekQuaternion.z,
                                        w: peekQuaternion.w
                                    }, 600)
                                    .easing(TWEEN.Easing.Quadratic.Out)
                                    .onUpdate(() => player.cupMesh.quaternion.normalize())
                                    .start();

                                UI.renderMyDice(player.dice);
                            }

                            if (onComplete) onComplete();
                        }
                    }, 100);
                }).start();
        }

        function getSeatOutwardDirection(player) {
            const dir = player?.seatPosition?.clone?.() ?? new THREE.Vector3(0, 0, 1);
            dir.y = 0;
            if (dir.lengthSq() === 0) return new THREE.Vector3(0, 0, 1);
            return dir.normalize();
        }

        function getCupPeekQuaternion(player, tilt) {
            const outward = getSeatOutwardDirection(player);
            const rightAxis = new THREE.Vector3(outward.z, 0, -outward.x).normalize();
            const base = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
            const tiltRotation = new THREE.Quaternion().setFromAxisAngle(rightAxis, -tilt);
            return tiltRotation.multiply(base);
        }

        function startRound() {
            game.state = 'ROLLING'; game.currentBid = null;
            UI.bidInputs.display.innerHTML = '첫 번째 베팅 대기 중...';
            UI.buttons.challenge.disabled = true;
            UI.clearLog(); UI.addLog(`=== 라운드 ${game.roundNumber} 시작 ===`);
            document.getElementById('game-info').innerText = `라운드 ${game.roundNumber} | 남은 주사위: ${game.getTotalDiceInPlay()}`;

            UI.hideMyDice();
            document.getElementById('action-panel').classList.remove('active');
            centerLight.color.setHex(0xffa555); bloomPass.strength = 0.8;

            let readyCount = 0;
            const activePlayers = game.getActivePlayers();

            game.players.forEach(p => {
                p.setStatus('');
                if (p.isEliminated) { p.cupMesh.visible = false; p.diceMeshes.forEach(d => d.visible = false); return; }
                p.cupMesh.visible = true; p.cupMesh.position.set(p.seatPosition.x, 0.7, p.seatPosition.z); p.cupMesh.rotation.set(Math.PI, 0, 0);
                p.diceMeshes.forEach(d => d.visible = false);
                // 멀티플레이: 서버에서 받은 주사위 사용, 로컬: 랜덤 굴림
                if (window.__BONEDICE_MULTIPLAYER_ACTIVE && window.__BONEDICE_LAST_SERVER_STATE?.gameState?.playerDice) {
                    const serverDice = window.__BONEDICE_LAST_SERVER_STATE.gameState.playerDice[p.serverPlayerId];
                    if (serverDice) {
                        p.dice = [...serverDice];
                    } else {
                        p.rollDice();
                    }
                } else {
                    p.rollDice();
                }
            });

            const roundCameraPreset = window.__BONEDICE_MULTIPLAYER_ACTIVE ? getMultiplayerCameraPreset() : CamPos.PLAYER;
            moveCamera(roundCameraPreset, 1500, TWEEN.Easing.Cubic.InOut, () => {
                UI.showDramaticMessage("굴리세요!");
                activePlayers.forEach(p => {
                    animateDiceRoll(p, p.isHuman, () => {
                        readyCount++;
                        if (readyCount === activePlayers.length) {
                            game.state = 'PLAYING';
                            processTurn();
                        }
                    });
                });
            });
        }

function processTurn() {
            if (game.state !== 'PLAYING') return;
            if (window.__BONEDICE_MULTIPLAYER_ACTIVE) {
                if (window.__BONEDICE_LAST_SERVER_STATE) {
                    applyMultiplayerServerState(window.__BONEDICE_LAST_SERVER_STATE);
                    return;
                }
                document.getElementById('action-panel').classList.remove('active');
                document.getElementById('player-status-hint').innerText = "Waiting for server turn state...";
                UI.buttons.bid.disabled = true;
                UI.buttons.challenge.disabled = true;
                return;
            }
            const player = game.players[game.currentPlayerIndex];

            if (game.getActivePlayers().length <= 1) { endGame(); return; }

            if (player.isHuman) {
                player.setStatus("당신의 차례");
                UI.addLog("당신의 차례입니다.", 'turn');
                document.getElementById('action-panel').classList.add('active');
                document.getElementById('player-status-hint').innerText = "베팅을 올리거나 거짓말을 선언하세요.";
                UI.buttons.challenge.disabled = (game.currentBid === null);

                if (game.currentBid) {
                    let nextQty = game.currentBid.quantity;
                    let nextFace = game.currentBid.faceValue + 1;
                    if (nextFace > 6) { nextFace = 2; nextQty++; }
                    UI.setBidInput(nextQty, nextFace);
                } else { UI.setBidInput(1, 2); }
                validateInputs();
            } else {
                player.setStatus("생각 중...");
                document.getElementById('action-panel').classList.remove('active');
                SoundFX.playTensionDrone();

                // AI 플레이어 쪽으로 카메라 살짝 이동 (전체 시야를 너무 뺏지 않도록 배율 조절)
                const lookPos = new THREE.Vector3().copy(player.seatPosition).multiplyScalar(0.25);
                new TWEEN.Tween(currentCamTarget).to(lookPos, 800).easing(TWEEN.Easing.Quadratic.InOut).start();

                setTimeout(() => { executeAITurn(player); }, 2000 + Math.random() * 1500);
            }
        }

        function executeAITurn(aiPlayer) {
            const totalUnknownDice = game.getTotalDiceInPlay() - aiPlayer.totalDice;
            let willChallenge = false;

            if (game.currentBid) {
                const bQty = game.currentBid.quantity; const bFace = game.currentBid.faceValue;
                const aiHas = aiPlayer.dice.filter(d => d === bFace).length;
                const needed = bQty - aiHas;
                const expected = totalUnknownDice * (1 / 6);

                if (game.config.difficulty === AI_DIFFICULTY.EASY) willChallenge = (Math.random() < 0.2) || (needed > totalUnknownDice);
                else if (game.config.difficulty === AI_DIFFICULTY.NORMAL) willChallenge = needed > (expected + 1.5);
                else {
                    willChallenge = needed > expected + 0.5;
                    if (!willChallenge && Math.random() < 0.1) willChallenge = true; // 가끔 블러핑 견제
                }
                if (bQty > game.getTotalDiceInPlay()) willChallenge = true;
            }

            if (willChallenge) {
                aiPlayer.setStatus("거짓말!!");
                handleChallenge(aiPlayer.id); return;
            }

            let nextQty = game.currentBid ? game.currentBid.quantity : 1;
            let nextFace = game.currentBid ? game.currentBid.faceValue : 1;

            if (game.currentBid) {
                if (game.config.difficulty === AI_DIFFICULTY.EASY) {
                    if (Math.random() > 0.5 && nextFace < 6) nextFace++;
                    else { nextQty++; nextFace = Math.floor(Math.random() * 5) + 2; }
                } else {
                    const counts = {}; aiPlayer.dice.forEach(d => counts[d] = (counts[d] || 0) + 1);
                    let bestFace = 2; let maxCount = 0;
                    for (let f = 2; f <= 6; f++) { if ((counts[f] || 0) > maxCount) { maxCount = counts[f]; bestFace = f; } }

                    if (bestFace > nextFace && nextQty === game.currentBid.quantity) nextFace = bestFace;
                    else { nextQty++; nextFace = bestFace; }

                    if (game.config.difficulty === AI_DIFFICULTY.HARD && Math.random() < 0.4) nextFace = Math.floor(Math.random() * 5) + 2; // 블러핑
                }
            } else { nextFace = Math.floor(Math.random() * 5) + 2; }

            if (nextQty > game.getTotalDiceInPlay()) { handleChallenge(aiPlayer.id); return; }

            submitBid(new Bid(nextQty, nextFace, aiPlayer.id));
        }

        class Bid {
            constructor(q, f, p) { this.quantity = q; this.faceValue = f; this.playerId = p; }
        }

        function submitBid(bid) {
            game.currentBid = bid;
            const p = game.players[bid.playerId];

            SoundFX.playWoodThud();
            UI.addLog(`${p.name} 베팅: <span class="text-yellow-400">${bid.quantity}</span> × ${UI.getDieHTML(bid.faceValue)}`);
            p.setStatus(`베팅: <span class="text-yellow-400">${bid.quantity}</span> × ${UI.getDieHTML(bid.faceValue)}`);

            UI.bidInputs.display.innerHTML = `<span class="text-sm font-bold">현재 판돈:</span> <br> <span class="highlight-bid">${bid.quantity}</span> <span class="text-gray-400 px-2">×</span> ${UI.getDieHTML(bid.faceValue)} <br><span class="text-sm text-gray-500 mt-1 block">${p.name}</span>`;

            new TWEEN.Tween(currentCamTarget).to(CamPos.PLAYER.t, 500).start();
            game.nextTurn();
            processTurn();
        }

        // --- MSG 팍팍: 도전 연출 (숨막히는 긴장감) ---
        function handleChallenge(challengerId) {
            game.state = 'REVEAL';
            document.getElementById('action-panel').classList.remove('active');

            const challenger = game.players[challengerId];
            const bidder = game.players[game.currentBid.playerId];

            // 1. 일시정지 및 붉은 조명 확산
            SoundFX.playHeartbeat();
            UI.addLog(`!!! ${challenger.name} 님이 ${bidder.name} 에게 거짓말을 선언했습니다 !!!`, 'challenge');
            UI.showDramaticMessage("거짓말!", true);

            // 조명 붉게, 블룸 터트리기 (배경이 하얗게 타지 않도록 수치 안정화)
            new TWEEN.Tween(centerLight.color).to({ r: 0.7, g: 0.05, b: 0.05 }, 500).start();
            new TWEEN.Tween(bloomPass).to({ strength: 1.0, threshold: 0.5 }, 500).start();

            // 화면 줌인 (슬로우모션 느낌)
            moveCamera(CamPos.CHALLENGE, 2000, TWEEN.Easing.Quadratic.Out);
            shakeCamera(0.5, 1000);

            // 2. 심호흡 후 모든 주사위 컵 오픈
            setTimeout(() => { revealDice(challenger, bidder); }, 2500);
        }

        function revealDice(challenger, bidder) {
            SoundFX.playSlam();
            shakeCamera(0.8, 500);
            document.getElementById('damage-overlay').style.boxShadow = "inset 0 0 200px rgba(255, 0, 0, 0.8)";

            // 탑뷰로 이동하여 전체 테이블 확인
            moveCamera(CamPos.REVEAL, 1500, TWEEN.Easing.Cubic.Out);

            // 모든 플레이어 주사위 가지런히 공개
            game.getActivePlayers().forEach(p => {
                // 컵을 위로 치우기
                new TWEEN.Tween(p.cupMesh.position).to({ y: 3.0 }, 800).easing(TWEEN.Easing.Back.In).start();
                new TWEEN.Tween(p.cupMesh.rotation).to({ x: Math.PI / 2, z: (Math.random() - 0.5) * 2 }, 800).start();

                const distToCenter = Math.sqrt(p.seatPosition.x ** 2 + p.seatPosition.z ** 2);
                const dirX = -p.seatPosition.x / distToCenter; // 중앙 방향 X
                const dirZ = -p.seatPosition.z / distToCenter; // 중앙 방향 Z
                const rightX = -dirZ; // 플레이어 기준 우측 X
                const rightZ = dirX;  // 플레이어 기준 우측 Z

                p.diceMeshes.forEach((die, idx) => {
                    if (idx >= p.totalDice) return;
                    die.visible = true;
                    const tFace = p.dice[idx];
                    const tRot = faceRotations[tFace];

                    // 겹치지 않게 Grid(2행 3열 등)로 계산
                    const dicePerRow = 3;
                    const spacing = 0.55; // 주사위 간격
                    const row = Math.floor(idx / dicePerRow);
                    const col = idx % dicePerRow;
                    const totalCols = Math.min(p.totalDice - row * dicePerRow, dicePerRow);

                    const localX = (col - (totalCols - 1) / 2) * spacing;
                    const forwardOffset = 0.8 + (row * spacing); // 중앙으로 전진

                    const tX = p.seatPosition.x + (dirX * forwardOffset) + (rightX * localX);
                    const tZ = p.seatPosition.z + (dirZ * forwardOffset) + (rightZ * localX);

                    // 위에서부터 제자리로 떨어지는 연출
                    die.position.set(tX, 1.5, tZ);

                    new TWEEN.Tween(die.position).to({ y: [0.225, 0.4, 0.225] }, 800).interpolation(TWEEN.Interpolation.Bezier).easing(TWEEN.Easing.Quadratic.Out).start();

                    // 주사위 면이 위를 향하게 회전 (플레이어 방향으로 정렬)
                    const angleToCenter = Math.atan2(-dirX, -dirZ);
                    // Euler 순서를 YXZ로 변경하여 X, Z 회전(윗면 결정) 후 Y 회전(방향 전환)이 적용되도록 함
                    die.rotation.setFromQuaternion(die.quaternion, 'YXZ');
                    new TWEEN.Tween(die.rotation).to({ x: tRot.x, y: tRot.y + Math.PI * 2 + angleToCenter, z: tRot.z }, 800).start();
                });
            });

            // 3. 진실 확인 및 결과 표시
            setTimeout(() => {
                document.getElementById('damage-overlay').style.boxShadow = "inset 0 0 150px rgba(255, 0, 0, 0)";

                const targetFace = game.currentBid.faceValue;
                const targetQty = game.currentBid.quantity;
                let actualCount = 0;

                // 정답 주사위들 강조 (스스로 빛을 내는 재질로 변경하여 그림자에 묻히지 않음)
                game.getActivePlayers().forEach(p => {
                    p.diceMeshes.forEach((mesh, idx) => {
                        if (idx < p.totalDice && p.dice[idx] === targetFace) {
                            actualCount++;
                            // 발광 재질로 교체
                            mesh.children[0].material = matDiceHighlight;

                            new TWEEN.Tween(mesh.position).to({ y: 0.5 }, 500).easing(TWEEN.Easing.Quadratic.Out).yoyo(true).repeat(Infinity).start();
                            new TWEEN.Tween(mesh.scale).to({ x: 1.3, y: 1.3, z: 1.3 }, 500).start(); // 크기 너무 커지지 않게 조절
                        }
                    });
                });

                let msg = ""; let loser = null;
                const claimText = `${bidder.name}의 주장: <span class="text-yellow-400">${targetQty}</span> × ${UI.getDieHTML(targetFace)}`;
                const actualText = `실제 개수: <span class="text-yellow-400">${actualCount}</span> × ${UI.getDieHTML(targetFace)}`;

                if (actualCount >= targetQty) {
                    msg = "진실이었습니다."; loser = challenger;
                    UI.addLog(`결과: <span class="text-yellow-400">${actualCount}</span>개. ${challenger.name} 피해!`);
                } else {
                    msg = "거짓이었습니다!"; loser = bidder;
                    UI.addLog(`결과: <span class="text-yellow-400">${actualCount}</span>개. ${bidder.name} 피해!`);
                }

                setTimeout(() => {
                    loser.loseLife();
                    if (loser.isHuman) SoundFX.playTone(150, 'sawtooth', 1.0, 0.5, true); // 피격음
                    else SoundFX.playTone(800, 'sine', 0.5, 0.2); // 성공음

                    document.getElementById('result-claim').innerHTML = claimText;
                    document.getElementById('result-actual').innerHTML = actualText;
                    document.getElementById('result-outcome').innerText = msg + `\n${loser.name} 생명력 감소!`;
                    UI.showScreen('result');

                    // 조명 정상화
                    new TWEEN.Tween(centerLight.color).to({ r: 1, g: 0.65, b: 0.33 }, 1000).start(); // 0xffa555
                    new TWEEN.Tween(bloomPass).to({ strength: 0.8, threshold: 0.6 }, 1000).start();

                    game.currentPlayerIndex = loser.id;
                    if (loser.isEliminated) {
                        UI.addLog(`☠️ ${loser.name} 사망! 바다의 제물이 되었습니다.`);
                        game.nextTurn();
                    }
                }, 2000);
            }, 1500);
        }

        UI.buttons.nextRound.onclick = () => {
            SoundFX.playClick();
            console.log('[NextRound] Button clicked. Multiplayer:', window.__BONEDICE_MULTIPLAYER_ACTIVE);
            
            try {
                // 주사위 재질 원상복구
                game.players.forEach(p => {
                    if (p.diceMeshes) {
                        p.diceMeshes.forEach(mesh => {
                            if (mesh.children && mesh.children.length > 0) {
                                mesh.children[0].material = matDiceBase;
                                mesh.children.forEach(c => { if (c.name === "dot") c.material = matDiceDots; });
                            }
                            mesh.scale.set(1, 1, 1);
                        });
                    }
                });
                TWEEN.removeAll(); // 뛰는 애니메이션 제거 (한 번만 호출)
            } catch (e) {
                console.error("Cleanup error in nextRound.onclick:", e);
            }

            if (window.__BONEDICE_MULTIPLAYER_ACTIVE) {
                UI.buttons.nextRound.disabled = true;
                const loser = game.players[game.currentPlayerIndex];
                const loserServerId = loser ? loser.serverPlayerId : null;
                console.log('[NextRound] Sending nextRound. loser:', loser?.name, 'loserServerId:', loserServerId);
                if (window.__BONEDICE_MULTIPLAYER_ACTION_HANDLER) {
                    window.__BONEDICE_MULTIPLAYER_ACTION_HANDLER({
                        type: 'nextRound',
                        payload: { loserPlayerId: loserServerId }
                    }).then(result => {
                        console.log('[NextRound] Server response received:', result);
                    }).catch(e => {
                        console.error('[NextRound] Server action FAILED:', e);
                        UI.buttons.nextRound.disabled = false;
                    });
                } else {
                    console.error('[NextRound] NO ACTION HANDLER!');
                    UI.buttons.nextRound.disabled = false;
                }
                document.getElementById('player-status-hint').innerText = "다음 라운드를 준비하는 중...";
                return;
            }

            if (game.getActivePlayers().length <= 1) endGame();
            else if (game.players[0].isEliminated) endGame(false);
            else { game.roundNumber++; UI.showScreen('hud'); startRound(); }
        };

        function endGame(humanWon = null) {
            game.state = 'GAMEOVER'; UI.showScreen('gameOver');
            if (humanWon === null) humanWon = !game.players[0].isEliminated; // 인덱스 버그 수정

            const title = document.getElementById('game-over-title');
            const desc = document.getElementById('game-over-desc');

            if (humanWon) {
                title.innerText = "최후의 승자"; title.className = "text-5xl text-yellow-500 title-glow cinzel";
                desc.innerText = "모든 금화는 당신의 것입니다.";
                SoundFX.playTone(440, 'sine', 0.5, 0.2); setTimeout(() => SoundFX.playTone(660, 'sine', 1.0, 0.2), 300);
            } else {
                title.innerText = "사망"; title.className = "text-6xl text-red-600 font-black";
                desc.innerText = "당신의 시체는 깊은 바다로 가라앉았습니다.";
                SoundFX.playTone(100, 'sawtooth', 2.0, 0.4, true);
            }
        }

        // 시작/종료 이벤트
        UI.buttons.start.onclick = () => {
            SoundFX.playClick();
            game.config.numPlayers = parseInt(document.getElementById('config-players').value);
            game.config.dicePerPlayer = parseInt(document.getElementById('config-dice').value);
            game.config.lives = parseInt(document.getElementById('config-lives').value);
            game.config.difficulty = document.getElementById('config-diff').value;

            // 새 게임을 위해 기존 플레이어들의 렌더링 메시와 물리 바디를 완벽하게 삭제(메모리 누수 및 화면 잔류 방지)
            if (game.players && game.players.length > 0) {
                game.players.forEach(p => {
                    if (p.cupMesh) scene.remove(p.cupMesh);
                    if (p.diceMeshes) p.diceMeshes.forEach(d => scene.remove(d));
                    if (p.diceBodies) p.diceBodies.forEach(b => world.removeBody(b));
                    if (p.barrierBodies) p.barrierBodies.forEach(b => world.removeBody(b));
                });
            }

            game.init();
            applyPendingMultiplayerRoomContext();
            UI.buildDiceFaceSelector(); setupSceneForPlayers();
            applyMultiplayerCameraPerspective(0);
            UI.showScreen('hud'); startRound();
        };

        UI.buttons.bid.onclick = () => {
            if (window.__BONEDICE_MULTIPLAYER_ACTIVE) {
                const input = UI.getBidInput();
                if (window.__BONEDICE_MULTIPLAYER_ACTION_HANDLER) {
                    window.__BONEDICE_MULTIPLAYER_ACTION_HANDLER({
                        type: 'bid',
                        payload: { quantity: input.qty, faceValue: input.face },
                    });
                }
                return;
            }
            if (game.state !== 'PLAYING' || !game.players[game.currentPlayerIndex].isHuman) return;
            const input = UI.getBidInput(); submitBid(new Bid(input.qty, input.face, 0));
        };

        UI.buttons.challenge.onclick = () => {
            if (window.__BONEDICE_MULTIPLAYER_ACTIVE) {
                if (window.__BONEDICE_MULTIPLAYER_ACTION_HANDLER) {
                    window.__BONEDICE_MULTIPLAYER_ACTION_HANDLER({ type: 'challenge', payload: {} });
                }
                return;
            }
            if (game.state !== 'PLAYING' || !game.players[game.currentPlayerIndex].isHuman || !game.currentBid) return; // 인덱스 버그 수정
            handleChallenge(0);
        };

        // --- 일시정지 (ESC) 로직 ---
        function applyPendingMultiplayerRoomContext() {
            const context = window.__BONEDICE_PENDING_ROOM_CONTEXT;
            if (!window.__BONEDICE_MULTIPLAYER_ACTIVE || !context?.room) return;

            const players = [...context.room.players].sort((a, b) => a.seatIndex - b.seatIndex);
            game.players.forEach((player, index) => {
                const roomPlayer = players[index];
                if (!roomPlayer) {
                    player.isEliminated = true;
                    player.totalDice = 0;
                    player.lives = 0;
                    player.dice = [];
                    player.setStatus('');
                    if (player.nameplateElem) player.nameplateElem.classList.add('hidden');
                    return;
                }
                player.name = roomPlayer.name;
                player.serverPlayerId = roomPlayer.playerId;
                player.isHuman = roomPlayer.playerId === context.selfPlayerId;
                player.totalDice = context.room.settings.dicePerPlayer;
                player.lives = context.room.settings.lives;
            });
        }

        let multiplayerRoulette = null;

        function getMultiplayerCameraPreset() {
            const selfPlayer = game.players.find(p => p.isHuman && p.seatPosition);
            if (!selfPlayer) return CamPos.PLAYER;

            const dir = selfPlayer.seatPosition.clone();
            dir.y = 0;
            if (dir.lengthSq() === 0) return CamPos.PLAYER;
            dir.normalize();

            return {
                p: new THREE.Vector3(dir.x * 9.5, 6.5, dir.z * 9.5),
                t: new THREE.Vector3(-dir.x * 0.35, -0.45, -dir.z * 0.35),
                fov: 50
            };
        }

        function applyMultiplayerCameraPerspective(duration = 0) {
            if (!window.__BONEDICE_MULTIPLAYER_ACTIVE) return;
            const preset = getMultiplayerCameraPreset();
            moveCamera(preset, duration);
            if (duration === 0) {
                camera.position.copy(preset.p);
                currentCamTarget.copy(preset.t);
                camera.lookAt(currentCamTarget);
            }
        }

        function createMultiplayerRoulette() {
            if (multiplayerRoulette) return multiplayerRoulette;

            const group = new THREE.Group();
            group.name = 'MultiplayerRoulette';
            group.position.set(0, 0.78, 0);
            group.scale.setScalar(1.18);
            group.visible = false;

            const base = new THREE.Mesh(
                new THREE.CylinderGeometry(1.45, 1.55, 0.16, 96),
                new THREE.MeshPhysicalMaterial({
                    color: 0x7a4e18,
                    roughness: 0.22,
                    metalness: 1.0,
                    clearcoat: 0.55,
                    clearcoatRoughness: 0.18
                })
            );
            base.castShadow = true;
            base.receiveShadow = true;
            group.add(base);

            const darkInset = new THREE.Mesh(
                new THREE.CylinderGeometry(1.08, 1.08, 0.18, 96),
                new THREE.MeshPhysicalMaterial({
                    color: 0x1b1008,
                    roughness: 0.45,
                    metalness: 0.7,
                    clearcoat: 0.25
                })
            );
            darkInset.position.y = 0.04;
            group.add(darkInset);

            const ring = new THREE.Mesh(new THREE.TorusGeometry(1.53, 0.055, 16, 128), matGold);
            ring.rotation.x = Math.PI / 2;
            ring.position.y = 0.13;
            group.add(ring);

            const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.035, 16, 96), matGold);
            innerRing.rotation.x = Math.PI / 2;
            innerRing.position.y = 0.16;
            group.add(innerRing);

            const emblem = new THREE.Mesh(
                new THREE.CylinderGeometry(0.38, 0.38, 0.2, 64),
                new THREE.MeshPhysicalMaterial({
                    color: 0xd8b056,
                    roughness: 0.18,
                    metalness: 1.0,
                    clearcoat: 0.7
                })
            );
            emblem.position.y = 0.19;
            group.add(emblem);

            const pointer = new THREE.Group();
            pointer.name = 'RoulettePointer';
            pointer.position.y = 0.32;

            const shaft = new THREE.Mesh(
                new THREE.CylinderGeometry(0.045, 0.065, 1.55, 18),
                new THREE.MeshPhysicalMaterial({
                    color: 0xf2c66b,
                    roughness: 0.18,
                    metalness: 1.0,
                    clearcoat: 0.5
                })
            );
            shaft.rotation.x = Math.PI / 2;
            shaft.position.z = 0.58;
            shaft.castShadow = true;
            pointer.add(shaft);

            const tip = new THREE.Mesh(
                new THREE.ConeGeometry(0.17, 0.38, 32),
                new THREE.MeshPhysicalMaterial({
                    color: 0xffdf82,
                    roughness: 0.12,
                    metalness: 1.0,
                    clearcoat: 0.65
                })
            );
            tip.rotation.x = Math.PI / 2;
            tip.position.z = 1.39;
            tip.castShadow = true;
            pointer.add(tip);

            const counterWeight = new THREE.Mesh(
                new THREE.SphereGeometry(0.16, 32, 16),
                matGold
            );
            counterWeight.position.z = -0.28;
            counterWeight.castShadow = true;
            pointer.add(counterWeight);

            group.add(pointer);

            const glow = new THREE.PointLight(0xffca72, 2.4, 4.8);
            glow.position.set(0, 1.15, 0);
            group.add(glow);

            scene.add(group);

            multiplayerRoulette = {
                group,
                base,
                pointer,
                activeKey: null,
                completedKeys: new Set(),
                rafId: null
            };
            return multiplayerRoulette;
        }

        function showMultiplayerRoulette3D(room, gameState) {
            if (!gameState?.roulette) return;
            const roulette = createMultiplayerRoulette();
            const key = `${gameState.roulette.startedAt}:${gameState.roulette.winnerPlayerId}`;

            if (gameState.phase === 'ROULETTE_SPINNING') {
                roulette.group.visible = true;
                roulette.group.scale.setScalar(1.18);
                if (roulette.activeKey !== key) {
                    roulette.activeKey = key;
                    roulette.completedKeys.delete(key);
                    animateMultiplayerRoulette3D(roulette, gameState.roulette);
                }
                game.players.forEach(p => p.setStatus('Captain draw'));
                return;
            }

            if (gameState.phase === 'BETTING') {
                if (roulette.completedKeys.has(key)) return;
                roulette.completedKeys.add(key);
                roulette.pointer.rotation.y = THREE.MathUtils.degToRad(gameState.roulette.finalAngleDeg);
                setTimeout(() => hideMultiplayerRoulette3D(), 900);
            }
        }

        function animateMultiplayerRoulette3D(roulette, data) {
            if (roulette.rafId) cancelAnimationFrame(roulette.rafId);

            const start = data.startedAt;
            const duration = data.durationMs;
            const finalAngle = data.finalAngleDeg;
            const initialAngle = finalAngle - 360 * 7;
            SoundFX.playTensionDrone();

            const tick = () => {
                const now = Date.now();
                const t = Math.min(Math.max((now - start) / duration, 0), 1);
                const eased = 1 - Math.pow(1 - t, 4);
                const jitter = (1 - t) * Math.sin(t * 140) * 3;
                const angle = initialAngle + (finalAngle - initialAngle) * eased + jitter;

                roulette.pointer.rotation.y = THREE.MathUtils.degToRad(angle);
                roulette.base.rotation.y = THREE.MathUtils.degToRad(-angle * 0.18);
                roulette.group.position.y = 0.78 + Math.sin(t * Math.PI) * 0.1;

                if (t < 1) {
                    roulette.rafId = requestAnimationFrame(tick);
                    return;
                }

                roulette.pointer.rotation.y = THREE.MathUtils.degToRad(finalAngle);
                roulette.group.position.y = 0.82;
                SoundFX.playWoodThud();
            };

            roulette.rafId = requestAnimationFrame(tick);
        }

        function hideMultiplayerRoulette3D() {
            if (!multiplayerRoulette) return;
            multiplayerRoulette.group.visible = false;
            if (multiplayerRoulette.rafId) {
                cancelAnimationFrame(multiplayerRoulette.rafId);
                multiplayerRoulette.rafId = null;
            }
        }

        function getLocalPlayerIndexByServerId(playerId) {
            if (!playerId) return -1;
            return game.players.findIndex(p => p.serverPlayerId === playerId);
        }

        function playMultiplayerChallengeResult(room, gameState) {
            if (!gameState.currentBid || !gameState.challengerPlayerId) return;

            const roundEndKey = `${gameState.roundNumber}:${gameState.actionVersion}:${gameState.challengerPlayerId}`;
            if (window.__BONEDICE_LAST_ROUND_END_KEY === roundEndKey) return;

            const challengerIndex = getLocalPlayerIndexByServerId(gameState.challengerPlayerId);
            const bidderIndex = getLocalPlayerIndexByServerId(gameState.currentBid.playerId);
            if (challengerIndex < 0 || bidderIndex < 0) {
                UI.addLog('Challenge received, but player mapping is not ready yet.', 'challenge');
                return;
            }

            window.__BONEDICE_LAST_ROUND_END_KEY = roundEndKey;
            game.currentBid = new Bid(
                gameState.currentBid.quantity,
                gameState.currentBid.faceValue,
                bidderIndex
            );
            game.currentPlayerIndex = challengerIndex;
            handleChallenge(challengerIndex);
        }

        function applyMultiplayerServerState({ room, gameState, selfPlayerId }) {
            if (!window.__BONEDICE_MULTIPLAYER_ACTIVE || !room || !gameState) return;
            console.log('[ApplyState] phase:', gameState.phase, 'roundNumber:', gameState.roundNumber, 'local roundNumber:', game.roundNumber, 'turnOwner:', gameState.turnOwnerPlayerId, 'gameState:', game.state);
            window.__BONEDICE_LAST_SERVER_STATE = { room, gameState, selfPlayerId };

            const actionPanel = document.getElementById('action-panel');
            const hint = document.getElementById('player-status-hint');
            const isMyTurn = gameState.phase === 'BETTING' && gameState.turnOwnerPlayerId === selfPlayerId;
            const turnPlayer = room.players.find(p => p.playerId === gameState.turnOwnerPlayerId);
            const turnIndex = game.players.findIndex(p => p.serverPlayerId === gameState.turnOwnerPlayerId);
            if (turnIndex >= 0) game.currentPlayerIndex = turnIndex;

            const bidOwnerIndex = getLocalPlayerIndexByServerId(gameState.currentBid?.playerId);
            game.currentBid = gameState.currentBid
                ? new Bid(gameState.currentBid.quantity, gameState.currentBid.faceValue, bidOwnerIndex >= 0 ? bidOwnerIndex : 0)
                : null;

            if (gameState.currentBid) {
                UI.bidInputs.display.innerHTML = `<span class="text-sm font-bold">Current bid:</span><br><span class="highlight-bid">${gameState.currentBid.quantity}</span> <span class="text-gray-400 px-2">x</span> ${UI.getDieHTML(gameState.currentBid.faceValue)}<br><span class="text-sm text-gray-500 mt-1 block">${gameState.currentBid.playerName}</span>`;
            } else if (gameState.phase === 'BETTING') {
                UI.bidInputs.display.innerHTML = `<span class="text-sm font-bold">First bid:</span><br><span class="highlight-bid">${turnPlayer?.name ?? 'Chosen player'}</span>`;
            } else if (gameState.phase === 'ROULETTE_SPINNING') {
                UI.bidInputs.display.innerHTML = 'Captain roulette is choosing the first bidder...';
            }

            showMultiplayerRoulette3D(room, gameState);

            if (gameState.phase === 'BETTING' && gameState.roundNumber > game.roundNumber) {
                try {
                    console.log(`[ApplyState] >>> Starting new round: ${gameState.roundNumber}, local was: ${game.roundNumber}`);
                    // 서버에서 받은 플레이어 상태(라이프) 동기화
                    if (room.players) {
                        game.players.forEach(p => {
                            const roomPlayer = room.players.find(rp => rp.playerId === p.serverPlayerId);
                            if (roomPlayer) {
                                p.lives = roomPlayer.lives;
                                if (p.lives <= 0) { p.isEliminated = true; p.totalDice = 0; p.dice = []; }
                                p.updateNameplate();
                            }
                        });
                    }
                    game.roundNumber = gameState.roundNumber;
                    UI.buttons.nextRound.disabled = false;
                    UI.showScreen('hud');
                    startRound();
                    console.log('[ApplyState] startRound() completed successfully');
                } catch (e) {
                    console.error('[ApplyState] Error starting next round:', e);
                }
                return;
            }

            if (gameState.phase === 'ROUND_END') {
                console.log('[ApplyState] ROUND_END received');
                actionPanel.classList.remove('active');
                UI.buttons.bid.disabled = true;
                UI.buttons.challenge.disabled = true;
                hint.innerText = 'Challenge accepted. Revealing dice.';
                playMultiplayerChallengeResult(room, gameState);
                return;
            }

            game.players.forEach((player) => {
                const roomPlayer = room.players.find(p => p.playerId === player.serverPlayerId);
                if (!roomPlayer) {
                    player.setStatus('Left');
                    player.nameplateElem?.classList.remove('active-turn');
                    return;
                }
                if (roomPlayer.playerId === gameState.turnOwnerPlayerId) {
                    player.setStatus('Current turn');
                    player.nameplateElem?.classList.add('active-turn');
                } else if (gameState.phase === 'ROULETTE_SPINNING') {
                    player.setStatus('Captain draw');
                    player.nameplateElem?.classList.remove('active-turn');
                } else {
                    player.setStatus(roomPlayer.status);
                    player.nameplateElem?.classList.remove('active-turn');
                }
            });

            if (gameState.phase !== 'BETTING') {
                actionPanel.classList.remove('active');
                UI.buttons.bid.disabled = true;
                UI.buttons.challenge.disabled = true;
                hint.innerText = 'Actions are locked while the server resolves the table state.';
                return;
            }

            if (isMyTurn) {
                actionPanel.classList.add('active');
                hint.innerText = 'Your turn. Place a higher bid or challenge.';
                UI.buttons.challenge.disabled = !gameState.currentBid;
                if (gameState.currentBid) {
                    let nextQty = gameState.currentBid.quantity;
                    let nextFace = gameState.currentBid.faceValue + 1;
                    if (nextFace > 6) { nextFace = 2; nextQty++; }
                    UI.setBidInput(nextQty, nextFace);
                } else {
                    UI.setBidInput(1, 2);
                }
                validateInputs();
            } else {
                actionPanel.classList.remove('active');
                UI.buttons.bid.disabled = true;
                UI.buttons.challenge.disabled = true;
                hint.innerText = `${turnPlayer?.name ?? 'Another player'} is choosing.`;
            }
        }

        window.boneDiceLocalGame = {
            startFromRoom(room, selfPlayerId) {
                window.__BONEDICE_MULTIPLAYER_ACTIVE = true;
                window.__BONEDICE_PENDING_ROOM_CONTEXT = { room, selfPlayerId };
                window.__BONEDICE_LAST_ROUND_END_KEY = null;
                document.getElementById('config-players').value = String(Math.max(2, Math.min(6, room.players.length)));
                document.getElementById('config-dice').value = String(room.settings.dicePerPlayer);
                document.getElementById('config-lives').value = String(room.settings.lives);
                UI.buttons.start.onclick();
            },
            applyServerState: applyMultiplayerServerState,
            setActionHandler(handler) {
                window.__BONEDICE_MULTIPLAYER_ACTION_HANDLER = handler;
            },
            exitMultiplayerMode() {
                window.__BONEDICE_MULTIPLAYER_ACTIVE = false;
                window.__BONEDICE_PENDING_ROOM_CONTEXT = null;
                window.__BONEDICE_MULTIPLAYER_ACTION_HANDLER = null;
                window.__BONEDICE_LAST_SERVER_STATE = null;
                window.__BONEDICE_LAST_ROUND_END_KEY = null;
            }
        };

        let isPaused = false;

        function togglePause() {
            if (game.state === 'MENU' || game.state === 'GAMEOVER') return;

            isPaused = !isPaused;
            if (isPaused) {
                UI.screens.pause.classList.remove('hidden');
                SoundFX.playClick();
            } else {
                UI.screens.pause.classList.add('hidden');
                SoundFX.playClick();
            }
        }

        UI.buttons.resume.onclick = togglePause;

        UI.buttons.surrender.onclick = () => {
            SoundFX.playClick();
            isPaused = false;
            UI.screens.pause.classList.add('hidden');
            game.state = 'MENU';
            UI.showScreen('menu');
            moveCamera(CamPos.MENU, 1500);
        };

        UI.buttons.restart.onclick = () => {
            SoundFX.playClick();
            game.state = 'MENU';
            UI.showScreen('menu');
            moveCamera(CamPos.MENU, 1500);
        };

        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') togglePause();
            if (isPaused) return; // 일시정지 중에는 다른 단축키 무시

            if (game.state === 'PLAYING' && game.players[game.currentPlayerIndex].isHuman) {
                if (e.key === 'Enter' && !UI.buttons.bid.disabled) UI.buttons.bid.click();
                if (e.key === 'c' || e.key === 'C') if (!UI.buttons.challenge.disabled) UI.buttons.challenge.click();
            }
            if (e.key === ' ' && game.state === 'REVEAL' && !UI.screens.result.classList.contains('hidden')) UI.buttons.nextRound.click();
        });

        window.addEventListener('resize', () => {
            camera.aspect = window.innerWidth / window.innerHeight; 
            if (currentCamPreset) {
                camera.fov = getResponsiveFOV(currentCamPreset.fov);
            }
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
            composer.setSize(window.innerWidth, window.innerHeight);
        });

        // 애니메이션 루프
        let time = 0;
        function animate(timestamp) {
            requestAnimationFrame(animate);
            TWEEN.update(timestamp);
            world.step(1 / 60);

            // 물리 동기화 (결과 공개 씬에서는 TWEEN 연출을 위해 물리 동기화 중단)
            if (game.state !== 'REVEAL') {
                game.players.forEach(p => {
                    if (p.diceBodies && p.diceMeshes) {
                        p.diceBodies.forEach((body, idx) => {
                            if (idx >= p.totalDice) return;
                            if (p.diceMeshes[idx] && p.diceMeshes[idx].visible) {
                                p.diceMeshes[idx].position.copy(body.position);
                                p.diceMeshes[idx].quaternion.copy(body.quaternion);
                            }
                        });
                    }
                });
            }

            // 파티클 애니메이션
            time += 0.005;
            const positions = dustParticles.geometry.attributes.position.array;
            for (let i = 0; i < dustCount; i++) {
                positions[i * 3] += Math.sin(time + i) * 0.002;
                positions[i * 3 + 1] += Math.cos(time * 0.5 + i) * 0.002;
                if (positions[i * 3 + 1] > 10) positions[i * 3 + 1] = -5;
            }
            dustParticles.geometry.attributes.position.needsUpdate = true;

            // 촛불 깜빡임 효과
            centerLight.intensity = 2.5 + Math.sin(time * 30) * 0.2 + Math.random() * 0.1;

            updateNameplatePositions();
            composer.render(); // renderer.render 대신 composer 사용
        }

        // 초기 메뉴 씬 설정
        moveCamera(CamPos.MENU, 0);
        camera.position.copy(CamPos.MENU.p);
        camera.lookAt(CamPos.MENU.t);

        window.onload = () => {
            animate();
            UI.showScreen('menu');
        };
