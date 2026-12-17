const $ = (id) => document.getElementById(id);
const home = $("homeView");
const auth = $("authView");
const garage = $("garageView");
const detail = $("detailView");
let mode = "login";

function show(view) {
  [home, auth, garage, detail].forEach((section) => section.classList.add("hidden"));
  view.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
  document.querySelector(".topbar").classList.toggle("hidden", view !== home);
  document.querySelector(".brands-preview").classList.toggle("hidden", view !== home);
  document.querySelector(".site-footer").classList.toggle("hidden", view !== home);
}

function setMode(next) {
  mode = next;
  $("authForm").reset();
  $("formMessage").textContent = "";
  $("authTitle").innerHTML = mode === "login" ? "ENTRE NA<br>SUA CONTA." : "CRIE SUA<br>CONTA.";
  $("authKicker").textContent = mode === "login" ? "BEM-VINDO DE VOLTA" : "FAÇA PARTE DA TRUCKZONE";
  $("authDescription").textContent = mode === "login" ? "A estrada está esperando por você." : "Sua paixão por caminhões começa aqui.";
  document.querySelector(".name-field").classList.toggle("hidden", mode === "login");
  $("name").required = mode === "register";
  $("password").autocomplete = mode === "login" ? "current-password" : "new-password";
  $("submitAuth").innerHTML = (mode === "login" ? "ENTRAR" : "CRIAR CONTA") + " <span aria-hidden=\"true\">↗</span>";
  $("switchText").innerHTML = mode === "login"
    ? 'Ainda não tem conta? <button id="switchAuth" type="button">Cadastre-se</button>'
    : 'Já tem uma conta? <button id="switchAuth" type="button">Entrar</button>';
  $("switchAuth").addEventListener("click", () => setMode(mode === "login" ? "register" : "login"));
}

function openAuth(next) {
  setMode(next);
  show(auth);
  $("email").focus();
}

async function request(url, data) {
  const response = await fetch(url, {
    method: data ? "POST" : "GET",
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
    credentials: "same-origin"
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Ocorreu um erro.");
  return result;
}

function enter(user) {
  $("welcomeText").textContent = `Olá, ${user.name.split(" ")[0]}! Escolha uma fabricante para começar a explorar.`;
  show(garage);
}

$("navLogin").addEventListener("click", () => openAuth("login"));
$("heroLogin").addEventListener("click", () => openAuth("login"));
$("heroRegister").addEventListener("click", () => openAuth("register"));
$("backHome").addEventListener("click", () => show(home));
$("backGarage").addEventListener("click", () => show(garage));

$("authForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = $("submitAuth");
  const submitMode = mode;
  submitButton.disabled = true;
  $("formMessage").textContent = "Aguarde...";
  const payload = { email: $("email").value, password: $("password").value };
  if (submitMode === "register") payload.name = $("name").value;

  try {
    const result = await request(submitMode === "login" ? "/api/login" : "/api/register", payload);
    enter(result.user);
  } catch (error) {
    $("formMessage").textContent = error.message;
  } finally {
    submitButton.disabled = false;
  }
});

$("logout").addEventListener("click", async () => {
  const button = $("logout");
  button.disabled = true;
  try {
    await request("/api/logout", {});
    show(home);
  } catch (error) {
    window.alert(error.message);
  } finally {
    button.disabled = false;
  }
});

const brandInfo = {
  Volvo: ["VOLVO", "Conheça uma fabricante reconhecida por tecnologia, segurança e desempenho nas estradas.", "/assets/truck-performance.svg"],
  Scania: ["SCANIA", "Explore uma marca que une tradição, potência e personalidade em cada caminhão.", "/assets/truck-titan.svg"],
  "Mercedes-Benz": ["MERCEDES-BENZ", "Descubra caminhões que valorizam conforto, confiança e inovação.", "/assets/truck-iron.svg"],
  DAF: ["DAF", "Veja uma fabricante conhecida pelo design, eficiência e conforto para longas viagens.", "/assets/truck-ranger.svg"]
};

document.querySelectorAll(".brand-card").forEach((card) => {
  card.addEventListener("click", () => {
    const info = brandInfo[card.dataset.brand];
    $("detailTitle").textContent = info[0];
    $("detailCopy").textContent = info[1];
    $("detailImage").style.backgroundImage = `url("${info[2]}")`;
    show(detail);
  });
});

setMode("login");
request("/api/me")
  .then((result) => {
    if (result.user) enter(result.user);
  })
  .catch((error) => console.error("Não foi possível verificar a sessão:", error));
