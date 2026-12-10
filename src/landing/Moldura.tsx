import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PAGINAS_LEGAIS, SITE } from './config';

/** Marca do iptv10reais (ícone do app + nome). */
function Marca() {
  return (
    <Link to="/home" className="marca" aria-label="iptv10reais, página inicial">
      <img src="/icons/icon-192.png" alt="" width="34" height="34" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
      <span>iptv10reais<b>TV</b></span>
    </Link>
  );
}

/** Cabeçalho das páginas institucionais. */
export function Cabecalho() {
  const [rolou, setRolou] = useState(false);
  const [aberto, setAberto] = useState(false);
  const navegar = useNavigate();
  useEffect(() => {
    const f = () => setRolou(window.scrollY > 24);
    f();
    window.addEventListener('scroll', f, { passive: true });
    return () => window.removeEventListener('scroll', f);
  }, []);
  const abrirWeb = () => {
    try { localStorage.setItem('saimo-entrou', '1'); } catch { /* sem armazenamento */ }
    navegar('/home');
  };
  const fechar = () => setAberto(false);
  return (
    <header className={`cab ${rolou ? 'rolou' : ''} ${aberto ? 'aberto' : ''}`}>
      <div className="cab-miolo">
        <Marca />
        <nav className="cab-nav" aria-label="Principal">
          <Link to="/suporte" onClick={fechar}>Suporte</Link>
          {/* No celular o botão "Abrir no navegador" do cabeçalho some: o caminho
              para o app (a tela inicial) fica no menu. */}
          <a href="/home" className="cab-nav-app" onClick={(e) => { e.preventDefault(); fechar(); abrirWeb(); }}>Abrir no navegador</a>
        </nav>
        <button type="button" className="botao botao-principal cab-cta" onClick={abrirWeb}>Abrir no navegador</button>
        <button type="button" className="cab-menu" aria-label="Menu" aria-expanded={aberto} onClick={() => setAberto(!aberto)}><i /><i /><i /></button>
      </div>
    </header>
  );
}

export function Rodape() {
  return (
    <footer className="rodape">
      <div className="miolo rodape-grade">
        <div>
          <Marca />
          <p className="rodape-texto">
            Player para as listas e os links que você adiciona. O iptv10reais é só o reprodutor:
            não fornece, não hospeda e não distribui canais, filmes ou séries.
          </p>
          <p className="rodape-selo">Feito no Brasil · v{SITE.versaoDoTexto} dos textos legais</p>
        </div>
        <div>
          <h4>Produto</h4>
          <Link to="/suporte">Suporte</Link>
        </div>
        <div>
          <h4>Legal</h4>
          {PAGINAS_LEGAIS.filter((p) => p.rota !== '/suporte').map((p) => <Link key={p.rota} to={p.rota}>{p.rotulo}</Link>)}
        </div>
      </div>
      <div className="miolo rodape-fim">
        <span>© {new Date().getFullYear()} {SITE.nomeCompleto}. Todos os direitos reservados.</span>
        <span>Nomes de marcas citados pertencem aos seus respectivos donos. O iptv10reais não tem relação com eles.</span>
      </div>
    </footer>
  );
}
