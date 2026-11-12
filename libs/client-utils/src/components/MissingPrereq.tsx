import { Link } from 'react-router-dom';

export function MissingPrereq({ text, linkTo, linkText }: { text: string; linkTo: string; linkText: string }) {
  return (
    <div className="status">
      <p>{text}</p>
      <p><Link to={linkTo}>{linkText}</Link></p>
    </div>
  );
}
