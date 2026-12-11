import { render, screen } from '@testing-library/react-native';

import { Avatar } from '../Avatar';

describe('Avatar', () => {
  it('muestra la inicial y una etiqueta accesible', async () => {
    await render(<Avatar name="ana" color="#0F766E" />);
    expect(screen.getByText('A')).toBeTruthy();
    expect(screen.getByLabelText('Avatar de ana')).toBeTruthy();
  });
});
