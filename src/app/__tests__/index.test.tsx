import { render, screen } from '@testing-library/react-native';

import Home from '../index';

describe('Home', () => {
  it('muestra el nombre de la app', async () => {
    await render(<Home />);
    expect(screen.getByRole('header')).toHaveTextContent('Mandado');
  });
});
