import {CustomerSavePanel} from './CustomerSavePanel';
import {useEffect,useRef,useState} from 'react';
import type {CustomerProposalMode,CustomerProposalTransport,CustomerProposalSnapshot} from '@seasonal-manager/shared-types';
import {fetchCustomerProposal,sendCustomerProposal,AssistantApiError} from '../../Services/Assistant/Assistant.dal';
import {newClientMessageId} from '../../Helpers/Assistant/Assistant.helpers';
import {CustomerProposalChat} from './CustomerProposalChat';
export function DurableCustomerProposal({id,enabled,mode,transport}:{id:number;enabled:boolean;mode?:CustomerProposalMode;transport?:CustomerProposalTransport}) {
  const [snapshot, setSnapshot] = useState<CustomerProposalSnapshot | null>(null),
    [error, setError] = useState("");
  const [saveAvailable,setSaveAvailable]=useState(false), [saved,setSaved]=useState(false);
  const [serverDisabled, setServerDisabled] = useState(false);
  const generation = useRef(0);
  const attempt = useRef<{
    text: string;
    revision: number;
    key: string;
  } | null>(null);
  useEffect(() => {
    let live = true;
    generation.current += 1;
    setSnapshot(null);setSaveAvailable(false);setSaved(false);
    setError("");
    setServerDisabled(false);
    attempt.current = null;
    fetchCustomerProposal(id)
      .then((s) => {
        if (live) setSnapshot(s);
      })
      .catch(() => {
        if (live) setError("לא הצלחנו לטעון את ההצעה. חזור לרשימה ונסה שוב.");
      });
    return () => {
      live = false;
      generation.current += 1;
    };
  }, [id]);
  if (error) return <p role="alert">{error}</p>;
  if (!snapshot) return <p>טוען הצעת לקוח...</p>;
  return <><CustomerSavePanel key={id} id={id} revision={snapshot.preview.revision} initial={snapshot.save} ready={snapshot.preview.readyForReview} enabled={enabled && !serverDisabled} onState={(available,saved)=>{setSaveAvailable(available);setSaved(saved);}} />
  <CustomerProposalChat saveFlow={saveAvailable} savedCustomer={saved} mode={mode} transport={transport} preview={snapshot.preview} messages={snapshot.messages.map(m=>({role:m.role,text:m.content}))}
    enabled={enabled && !serverDisabled && !saved} onSend={async(text,revision)=>{
      if (!enabled || serverDisabled) throw Error('disabled');
      const token=generation.current;
      const a=attempt.current?.text===text && attempt.current.revision===revision ? attempt.current : {text,revision,key:newClientMessageId()};
      attempt.current=a;
      try {
        const next=await sendCustomerProposal(id,text,a.key,revision);
        if(token!==generation.current)return;
        setSnapshot(next);attempt.current=null;
      } catch(e) {
        if(token!==generation.current)throw e;
        if(e instanceof AssistantApiError && e.code==='customer_proposal_disabled')setServerDisabled(true);
        if(e instanceof AssistantApiError && e.code==='customer_proposal_stale'){
          const next=await fetchCustomerProposal(id);if(token===generation.current){setSnapshot(next);attempt.current=null;}
        }
        throw e;
      }
    }} /></>;
}
