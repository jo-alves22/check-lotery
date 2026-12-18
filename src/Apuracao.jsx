import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, UnauthorizedError } from './api.js';
import Trevo from './Trevo.jsx';

const TOTAL_SORTEADOS = 6;
const STORAGE_KEY = 'megasena:sorteados';
const FAIXAS = { 6: 'Sena', 5: 'Quina', 4: 'Quadra' };
const pad = (n) => String(n).padStart(2, '0');

function lerSalvos() {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(v) ? v.filter((n) => Number.isInteger(n) && n >= 1 && n <= 60).slice(0, TOTAL_SORTEADOS) : [];
  } catch {
    return [];
  }
}

export default function Apuracao({ usuario, onLogout, onUnauthorized }) {
  const [boloes, setBoloes] = useState([]);
  const [fechados, setFechados] = useState(() => new Set());
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [sorteados, setSorteados] = useState(lerSalvos);
  const [texto, setTexto] = useState('');
  const [filtro, setFiltro] = useState('todos');

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      setBoloes((await api.jogos()).boloes);
    } catch (err) {
      if (err instanceof UnauthorizedError) return onUnauthorized();
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }, [onUnauthorized]);

  useEffect(() => { carregar(); }, [carregar]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(sorteados)); } catch { /* ignore */ }
  }, [sorteados]);

  const sorteadosSet = useMemo(() => new Set(sorteados), [sorteados]);
  const ordenados = useMemo(() => [...sorteados].sort((a, b) => a - b), [sorteados]);
  const completo = sorteados.length === TOTAL_SORTEADOS;

  function alternar(n) {
    setSorteados((atual) => {
      if (atual.includes(n)) return atual.filter((x) => x !== n);
      if (atual.length >= TOTAL_SORTEADOS) return atual;
      return [...atual, n];
    });
  }

  function aplicarTexto(e) {
    e.preventDefault();
    const nums = [...new Set((texto.match(/\d+/g) || []).map(Number))].filter((n) => n >= 1 && n <= 60);
    setSorteados(nums.slice(0, TOTAL_SORTEADOS));
    setTexto('');
  }

  const grupos = useMemo(() => {
    return boloes.map((b) => {
      const jogos = b.jogos
        .map((j) => {
          const acertos = j.numeros.filter((n) => sorteadosSet.has(n)).length;
          return { ...j, acertos, faixa: FAIXAS[acertos] };
        })
        .sort((x, y) => y.acertos - x.acertos || x.id - y.id);
      return { ...b, jogos, resumo: resumir(jogos) };
    });
  }, [boloes, sorteadosSet]);

  const todosJogos = grupos.flatMap((g) => g.jogos);
  const resumo = resumir(todosJogos);
  const totalPremiados = resumo[6] + resumo[5] + resumo[4];

  const minimoAcertos = { todos: 0, acertos: 1, premiados: 4 }[filtro];
  const gruposVisiveis = grupos
    .map((g) => ({ ...g, visiveis: g.jogos.filter((j) => j.acertos >= minimoAcertos) }))
    .filter((g) => filtro === 'todos' || g.visiveis.length > 0);

  function alternarGrupo(id) {
    setFechados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Trevo />
          <strong>Apuração Mega-Sena</strong>
        </div>
        <div className="topbar-actions">
          <span className="muted usuario-logado">{usuario}</span>
          <button className="btn btn-ghost" onClick={onLogout}>Sair</button>
        </div>
      </header>

      <main className="layout">
        <section className="card painel" aria-labelledby="t-sorteio">
          <div className="painel-head">
            <h2 id="t-sorteio">Números sorteados</h2>
            <span className={`contador ${completo ? 'ok' : ''}`}>{sorteados.length}/{TOTAL_SORTEADOS}</span>
          </div>

          <div className="selecionados" aria-live="polite">
            {Array.from({ length: TOTAL_SORTEADOS }, (_, i) => {
              const n = ordenados[i];
              return n ? (
                <button key={i} className="bola bola-sorteada" onClick={() => alternar(n)} title="Remover">{pad(n)}</button>
              ) : (
                <span key={i} className="bola bola-vazia" aria-hidden="true" />
              );
            })}
          </div>

          <form className="entrada-rapida" onSubmit={aplicarTexto}>
            <input
              inputMode="numeric"
              placeholder="Digite: 04 12 23 35 47 58"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              aria-label="Digitar números sorteados"
            />
            <button className="btn btn-primary" disabled={!texto.trim()}>OK</button>
          </form>

          <div className="volante" role="group" aria-label="Volante de 1 a 60">
            {Array.from({ length: 60 }, (_, i) => i + 1).map((n) => {
              const ativo = sorteadosSet.has(n);
              return (
                <button
                  key={n}
                  className={`num ${ativo ? 'ativo' : ''}`}
                  onClick={() => alternar(n)}
                  disabled={!ativo && completo}
                  aria-pressed={ativo}
                >
                  {pad(n)}
                </button>
              );
            })}
          </div>

          <button className="btn btn-ghost full" onClick={() => setSorteados([])} disabled={!sorteados.length}>
            Limpar sorteio
          </button>
        </section>

        <section className="resultados" aria-labelledby="t-result">
          <div className="resumo">
            <Stat rotulo="Sena" valor={resumo[6]} destaque={resumo[6] > 0} />
            <Stat rotulo="Quina" valor={resumo[5]} destaque={resumo[5] > 0} />
            <Stat rotulo="Quadra" valor={resumo[4]} destaque={resumo[4] > 0} />
          </div>

          <div className="result-head">
            <h2 id="t-result">
              Bolões <span className="muted">({boloes.length} · {todosJogos.length} jogos)</span>
            </h2>
            <button className="btn btn-ghost btn-sm" onClick={carregar} disabled={carregando}>
              {carregando ? 'Carregando…' : 'Recarregar'}
            </button>
          </div>

          <div className="filtros" role="tablist">
            {[
              ['todos', `Todos (${todosJogos.length})`],
              ['acertos', `Com acertos (${resumo.algum})`],
              ['premiados', `Premiados (${totalPremiados})`],
            ].map(([k, label]) => (
              <button key={k} role="tab" aria-selected={filtro === k} className={`chip ${filtro === k ? 'ativo' : ''}`} onClick={() => setFiltro(k)}>
                {label}
              </button>
            ))}
          </div>

          {!completo && sorteados.length > 0 && (
            <p className="aviso">Apuração parcial: {sorteados.length} de {TOTAL_SORTEADOS} números informados.</p>
          )}
          {erro && <p className="error" role="alert">{erro}</p>}

          {gruposVisiveis.map((g) => {
            const aberto = !fechados.has(g.id);
            const premiados = g.resumo[6] + g.resumo[5] + g.resumo[4];
            return (
              <section key={g.id} className="grupo">
                <button className="grupo-head" onClick={() => alternarGrupo(g.id)} aria-expanded={aberto}>
                  <span className={`seta ${aberto ? 'aberta' : ''}`} aria-hidden="true">›</span>
                  <span className="grupo-nome">{g.nome}</span>
                  <span className="grupo-info">
                    {g.jogos.length} {g.jogos.length === 1 ? 'jogo' : 'jogos'}
                    {g.jogos.length > 0 && <> · máx. {g.jogos[0].acertos}</>}
                  </span>
                  {premiados > 0 && (
                    <span className="badge premio-badge">{premiados} {premiados === 1 ? 'premiado' : 'premiados'}</span>
                  )}
                </button>
                {aberto && (
                  <ul className="lista">
                    {g.visiveis.map((j) => <Jogo key={j.id} jogo={j} sorteados={sorteadosSet} />)}
                    {g.visiveis.length === 0 && <li className="muted vazio">Nenhum jogo.</li>}
                  </ul>
                )}
              </section>
            );
          })}
          {!carregando && !erro && gruposVisiveis.length === 0 && (
            <p className="muted center-text">Nenhum jogo neste filtro.</p>
          )}
        </section>
      </main>
    </div>
  );
}

function resumir(jogos) {
  const r = { 6: 0, 5: 0, 4: 0, algum: 0 };
  for (const j of jogos) {
    if (j.faixa) r[j.acertos] += 1;
    if (j.acertos > 0) r.algum += 1;
  }
  return r;
}

function Jogo({ jogo: j, sorteados }) {
  const classe = j.faixa ? `premio p${j.acertos}` : '';
  return (
    <li className={`card jogo ${classe}`}>
      <div className="jogo-head">
        <span className="jogo-nome">{j.nome}</span>
        <span className={`badge ${j.acertos ? 'tem' : ''}`}>
          {j.acertos} {j.acertos === 1 ? 'acerto' : 'acertos'}
          {j.faixa && <> · {j.faixa}</>}
        </span>
      </div>
      <div className="jogo-nums">
        {j.numeros.map((n) => (
          <span key={n} className={`mini ${sorteados.has(n) ? 'hit' : ''}`}>{pad(n)}</span>
        ))}
      </div>
    </li>
  );
}

function Stat({ rotulo, valor, destaque }) {
  return (
    <div className={`stat ${destaque ? 'destaque' : ''}`}>
      <span className="stat-valor">{valor}</span>
      <span className="stat-rotulo">{rotulo}</span>
    </div>
  );
}
