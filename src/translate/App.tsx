import { useEffect, useState } from "react";
import "./App.css";
import { useDebounce } from "../common/useDebounce";
import { Settings } from "./Settings";
import { API } from "./API";
import { TransBox } from "./TransBox";
import {
  actions,
  useInitialiseTranslate,
  useTranslate,
} from "../store/translate";

function App() {
  useInitialiseTranslate();

  const { useAI, question, source, target } = useTranslate();
  const q = useDebounce(question, 1000) as string;

  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (q.length <= 1 || q !== useTranslate.getState().question || !source || !target) {
      actions.setLoading(false);
      return;
    }
    let current = true;
    actions.setLoading(true);
    const api = API();
    api[useAI ? "getOllamaTranslation" : "getTranslation"](source, target, q)
      .then((data) => {
        if (current) actions.setAnswer(data);
      })
      .catch(() => {
        if (!current) return;
        actions.setAnswer({ translatedText: "", alternatives: [] });
        setFailed(true);
      })
      .finally(() => {
        if (current) actions.setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [q, source, target, useAI]);

  return (
    <>
      <Settings />
      {failed && <div role="alert">Translation failed. Check the configured service.</div>}
      <TransBox />
    </>
  );
}

export default App;
