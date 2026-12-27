import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import '../../../styles/communities.css';

interface Props {
  initialValue?: string;
  onSearch: (term: string) => void;
}

export default function CommunitySearch({ initialValue = '', onSearch }: Props) {
  const [term, setTerm] = useState(initialValue);

  useEffect(() => {
    setTerm(initialValue);
  }, [initialValue]);

  return (
    <form
      className="community-search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(term.trim());
      }}
    >
      <label className="visually-hidden" htmlFor="community-search-input">
        Search communities by name, description, city or country
      </label>
      <Search size={17} aria-hidden="true" className="community-search-icon" />
      <input
        id="community-search-input"
        className="input community-search-input"
        type="search"
        value={term}
        maxLength={80}
        placeholder="Search communities by name, city or country"
        onChange={(event) => setTerm(event.target.value)}
      />
      <button type="submit" className="btn btn-primary">
        Search
      </button>
    </form>
  );
}
