class Patteo < Formula
  desc "Fast, keyboard-first terminal client for Paseo"
  homepage "https://github.com/achintya-7/patteo"
  version "0.8.0"
  license "Apache-2.0"

  on_macos do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.8.0/patteo-darwin-arm64.tar.gz"
      sha256 "a9c76040d79ff8c577728c4571268fbd2f0a77393a135010793e08cbeb703fa0"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.8.0/patteo-darwin-x64.tar.gz"
      sha256 "e309a8d77a22bead8858ac7a6e6a387fc3d39d895b1fa739bebfa5c2139f110f"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.8.0/patteo-linux-arm64.tar.gz"
      sha256 "ddea543bc5d6462a25d7b22aa195d91b8ce8d38fa2823491a12896454cc51549"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.8.0/patteo-linux-x64.tar.gz"
      sha256 "fbc9db7a4a24f121b5073c2fff4340ea3d10bf303cf16e684fda94d4c5f8a63c"
    end
  end

  def install
    bin.install "patteo"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/patteo --version")
  end
end
